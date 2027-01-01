import crypto from 'crypto';
import { z } from 'zod';
import {
  getFirestoreDocAsUser,
  queryFirestoreEqAsUser,
  verifyBearerFirebaseToken,
  type VerifiedCaller,
} from './firebaseVerify';
import {
  BUCKET_LIMITS_BYTES,
  LOGICAL_BUCKETS,
  getAllowedMimeTypesForBucket,
  getResolvedBuckets,
  getSupabaseAdminClient,
  getSupabaseConfigStatus,
  resolveBucketMapping,
  type LogicalBucket,
} from './supabaseServer';

export interface HandlerResult {
  status: number;
  body: Record<string, unknown>;
}

const safeIdRegex = /^[a-zA-Z0-9_-]{1,128}$/;

function sanitizeObjectName(rawName: string): string {
  const trimmed = rawName.trim();
  const lastDot = trimmed.lastIndexOf('.');
  const base = lastDot > 0 ? trimmed.slice(0, lastDot) : trimmed;
  const ext = lastDot > 0 ? trimmed.slice(lastDot).toLowerCase().replace(/[^a-z0-9.]/g, '') : '';
  const safeBase = base
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
  return `${safeBase || 'file'}${ext.slice(0, 12)}`;
}

function isSafeObjectPath(objectPath: string): boolean {
  if (!objectPath || objectPath.length > 500) return false;
  if (objectPath.startsWith('/') || objectPath.includes('\\') || objectPath.includes('\0')) return false;
  const segments = objectPath.split('/');
  return segments.every((seg) => seg.length > 0 && seg !== '.' && seg !== '..' && /^[a-zA-Z0-9._-]+$/.test(seg));
}

function sanitizeDownloadName(name?: string): string | undefined {
  if (!name) return undefined;
  return sanitizeObjectName(name);
}

function redactSecrets(raw: string): string {
  return raw
    .replace(/sb_secret_[A-Za-z0-9_-]+/g, '[redacted]')
    .replace(/sb_publishable_[A-Za-z0-9_-]+/g, '[redacted]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]')
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[redacted]');
}

function classifySupabaseError(err: unknown, fallback: string, bucketName?: string): HandlerResult {
  const e = err as { statusCode?: number; status?: number; message?: string; error?: string };
  const rawMsg = redactSecrets(String(e?.message || e?.error || fallback)).slice(0, 300);
  const lower = rawMsg.toLowerCase();

  if (lower.includes('bucket not found') || lower.includes('no such bucket')) {
    return {
      status: 404,
      body: {
        code: 'BUCKET_NOT_FOUND',
        error: `Supabase private bucket "${bucketName || 'configured bucket'}" was not found. Create it as a private bucket in Supabase Storage.`,
      },
    };
  }
  if (lower.includes('quota') || lower.includes('storage limit') || lower.includes('insufficient storage')) {
    return {
      status: 507,
      body: {
        code: 'STORAGE_QUOTA_EXCEEDED',
        error: 'Supabase Storage quota limit has been reached. Free up unused files before uploading again.',
      },
    };
  }
  if (lower.includes('exceeded the maximum allowed size') || lower.includes('payload too large') || e?.status === 413) {
    return {
      status: 413,
      body: {
        code: 'FILE_TOO_LARGE',
        error: rawMsg || 'Uploaded file exceeds the configured bucket size limit.',
      },
    };
  }
  if (lower.includes('mime type') && lower.includes('not supported')) {
    return {
      status: 415,
      body: {
        code: 'INVALID_FILE_TYPE',
        error: rawMsg,
      },
    };
  }
  if (lower.includes('not found') || lower.includes('object not found')) {
    return {
      status: 404,
      body: {
        code: 'OBJECT_NOT_FOUND',
        error: 'Requested file could not be found in Supabase Storage.',
      },
    };
  }

  const status = typeof e?.statusCode === 'number'
    ? e.statusCode
    : typeof e?.status === 'number' && e.status >= 400
      ? e.status
      : 500;
  return { status, body: { error: rawMsg } };
}

interface TrustedProfile {
  role: 'admin' | 'staff' | 'faculty' | 'student';
  status: string;
  assignedSubjects: string[];
}

async function resolveTrustedProfile(caller: VerifiedCaller): Promise<TrustedProfile> {
  if (!caller.emailVerified) {
    const err = new Error('Please verify your email address before uploading or accessing files.');
    (err as { statusCode?: number }).statusCode = 403;
    throw err;
  }

  const profileDoc = await getFirestoreDocAsUser(`users/${caller.uid}`, caller.idToken);
  if (!profileDoc) {
    if (caller.isBootstrappedAdmin) {
      return { role: 'admin', status: 'active', assignedSubjects: [] };
    }
    const err = new Error('No institutional user profile found for this account.');
    (err as { statusCode?: number }).statusCode = 403;
    throw err;
  }

  const status = String(profileDoc.status || '');
  const role = String(profileDoc.role || '') as TrustedProfile['role'];
  if (!['admin', 'staff', 'faculty', 'student'].includes(role)) {
    const err = new Error('Your account does not have a valid LMS role.');
    (err as { statusCode?: number }).statusCode = 403;
    throw err;
  }
  if (status !== 'active' && !caller.isBootstrappedAdmin) {
    const err = new Error('Your account has been deactivated. Contact your administrator.');
    (err as { statusCode?: number }).statusCode = 403;
    throw err;
  }

  const rawAssigned = Array.isArray(profileDoc.assignedSubjects) ? profileDoc.assignedSubjects : [];
  const assignedSubjects = rawAssigned.filter((x): x is string => typeof x === 'string');

  return {
    role: caller.isBootstrappedAdmin ? 'admin' : role,
    status: 'active',
    assignedSubjects,
  };
}

function isStaffRole(role: TrustedProfile['role']): boolean {
  return role === 'staff' || role === 'faculty';
}

function isAssignedToSubject(
  callerUid: string,
  profile: TrustedProfile,
  subjectId: string,
  subjectDoc: Record<string, unknown>
): boolean {
  if (profile.role === 'admin') return true;
  if (!isStaffRole(profile.role)) return false;
  return (
    String(subjectDoc.facultyId || '') === callerUid ||
    profile.assignedSubjects.includes(subjectId)
  );
}

const bucketStringSchema = z.string().min(2).max(64);

const signedUploadSchema = z.object({
  bucket: bucketStringSchema,
  fileName: z.string().min(1).max(200),
  contentType: z.string().min(3).max(160),
  fileSizeBytes: z.number().int().positive(),
  subjectId: z.string().regex(safeIdRegex).optional(),
  assignmentId: z.string().regex(safeIdRegex).optional(),
  studentId: z.string().regex(safeIdRegex).optional(),
});

const verifyObjectSchema = z.object({
  bucket: bucketStringSchema,
  objectPath: z.string().min(3).max(500),
  expectedContentType: z.string().min(3).max(160).optional(),
});

const signedDownloadSchema = z.object({
  bucket: bucketStringSchema,
  objectPath: z.string().min(3).max(500),
  downloadFileName: z.string().max(200).optional(),
  disposition: z.enum(['inline', 'attachment']).optional(),
});

const deleteObjectSchema = z.object({
  bucket: bucketStringSchema,
  objectPath: z.string().min(3).max(500),
});

export function handleStorageStatus(): HandlerResult {
  const cfg = getSupabaseConfigStatus();
  return {
    status: 200,
    body: {
      provider: 'supabase',
      configured: cfg.configured,
      missing: cfg.missing,
      invalidBuckets: cfg.invalidBuckets,
      buckets: [...LOGICAL_BUCKETS],
      bucketNames: cfg.bucketMap,
      limitsMb: {
        'course-materials': 25,
        'assignment-submissions': 15,
        certificates: 10,
        'profile-images': 5,
      },
    },
  };
}

/**
 * Authenticated Admin/Staff check verifying that configured private buckets exist
 * and are NOT publicly readable in Supabase Storage.
 */
export async function handleBucketHealth(authHeader: string | undefined): Promise<HandlerResult> {
  try {
    const caller = await verifyBearerFirebaseToken(authHeader);
    const profile = await resolveTrustedProfile(caller);
    if (profile.role !== 'admin' && !isStaffRole(profile.role)) {
      return { status: 403, body: { error: 'Only Admin or Staff accounts can inspect bucket health.' } };
    }

    const supabase = getSupabaseAdminClient();
    const { data, error } = await supabase.storage.listBuckets();
    if (error) {
      return classifySupabaseError(error, 'Unable to list Supabase Storage buckets.');
    }

    const existing = new Map((data || []).map((b) => [b.name, b]));
    const resolved = getResolvedBuckets();
    const report = LOGICAL_BUCKETS.map((logical) => {
      const actualName = resolved[logical];
      const found = existing.get(actualName);
      return {
        logical,
        bucketName: actualName,
        exists: Boolean(found),
        isPrivate: found ? !found.public : null,
        maxLimitMb: Math.round(BUCKET_LIMITS_BYTES[logical] / (1024 * 1024)),
      };
    });

    return {
      status: 200,
      body: {
        provider: 'supabase',
        allReady: report.every((b) => b.exists && b.isPrivate === true),
        buckets: report,
      },
    };
  } catch (err) {
    return classifySupabaseError(err, 'Failed to check Supabase bucket health.');
  }
}

export async function handleSignedUpload(
  authHeader: string | undefined,
  rawBody: unknown
): Promise<HandlerResult> {
  try {
    const parsed = signedUploadSchema.safeParse(rawBody);
    if (!parsed.success) {
      return {
        status: 400,
        body: { code: 'INVALID_REQUEST', error: 'Invalid upload request parameters.' },
      };
    }

    const mapping = resolveBucketMapping(parsed.data.bucket);
    if (!mapping) {
      return {
        status: 400,
        body: { code: 'INVALID_BUCKET', error: 'Requested storage bucket is not permitted.' },
      };
    }
    const { logical, actual: actualBucket } = mapping;
    const { fileName, contentType, fileSizeBytes, subjectId, assignmentId, studentId } = parsed.data;
    const normalizedMime = contentType.toLowerCase().trim();
    const maxBytes = BUCKET_LIMITS_BYTES[logical];

    if (fileSizeBytes > maxBytes) {
      const maxMb = Math.round(maxBytes / (1024 * 1024));
      return {
        status: 413,
        body: {
          code: 'FILE_TOO_LARGE',
          error: `File size exceeds the ${maxMb} MB limit for ${actualBucket}.`,
        },
      };
    }

    const allowedMimes = getAllowedMimeTypesForBucket(logical);
    if (!allowedMimes.has(normalizedMime)) {
      return {
        status: 415,
        body: {
          code: 'INVALID_FILE_TYPE',
          error: `Unsupported file type (${normalizedMime}) for ${actualBucket}.`,
        },
      };
    }

    const caller = await verifyBearerFirebaseToken(authHeader);
    const profile = await resolveTrustedProfile(caller);
    const safeName = sanitizeObjectName(fileName);
    const uniquePrefix = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    let objectPath = '';

    if (logical === 'course-materials') {
      if (profile.role !== 'admin' && !isStaffRole(profile.role)) {
        return {
          status: 403,
          body: { error: 'Only authorized Staff or Admin accounts can upload course materials.' },
        };
      }
      if (!subjectId) {
        return { status: 400, body: { error: 'A valid subjectId is required for course materials.' } };
      }
      const subjectDoc = await getFirestoreDocAsUser(`subjects/${subjectId}`, caller.idToken);
      if (!subjectDoc) {
        return { status: 404, body: { error: 'Selected subject was not found.' } };
      }
      if (!isAssignedToSubject(caller.uid, profile, subjectId, subjectDoc)) {
        return {
          status: 403,
          body: { error: 'You are not assigned to this subject and cannot upload materials for it.' },
        };
      }
      objectPath = `subjects/${subjectId}/${caller.uid}/${uniquePrefix}_${safeName}`;
    } else if (logical === 'assignment-submissions') {
      if (profile.role !== 'student') {
        return {
          status: 403,
          body: { error: 'Only verified Students can upload assignment submissions.' },
        };
      }
      if (!assignmentId) {
        return { status: 400, body: { error: 'A valid assignmentId is required for submissions.' } };
      }
      const asgDoc = await getFirestoreDocAsUser(`assignments/${assignmentId}`, caller.idToken);
      if (!asgDoc || String(asgDoc.status || '') !== 'published') {
        return { status: 404, body: { error: 'Published assignment not found.' } };
      }
      objectPath = `assignments/${assignmentId}/${caller.uid}/${uniquePrefix}_${safeName}`;
    } else if (logical === 'certificates') {
      if (profile.role !== 'admin') {
        return {
          status: 403,
          body: { error: 'Only Administrators can upload certificates.' },
        };
      }
      if (!studentId) {
        return { status: 400, body: { error: 'A valid studentId is required for certificates.' } };
      }
      const studentDoc = await getFirestoreDocAsUser(`users/${studentId}`, caller.idToken);
      if (!studentDoc) {
        return { status: 404, body: { error: 'Target student account was not found.' } };
      }
      objectPath = `students/${studentId}/${uniquePrefix}_${safeName}`;
    } else {
      // profile-images
      objectPath = `users/${caller.uid}/${uniquePrefix}_${safeName}`;
    }

    const supabase = getSupabaseAdminClient();
    const { data, error } = await supabase.storage
      .from(actualBucket)
      .createSignedUploadUrl(objectPath, { upsert: false });

    if (error || !data) {
      return classifySupabaseError(
        error,
        `Unable to create signed upload URL for bucket "${actualBucket}". Confirm the bucket exists and is private in Supabase.`,
        actualBucket
      );
    }

    return {
      status: 200,
      body: {
        bucket: actualBucket,
        logicalBucket: logical,
        objectPath: data.path,
        signedUrl: data.signedUrl,
        token: data.token,
        expiresIn: 120,
      },
    };
  } catch (err) {
    return classifySupabaseError(err, 'Failed to authorize signed upload.');
  }
}

/**
 * Verifies that a direct browser upload actually exists in the private Supabase bucket,
 * conforms to size limits and allowed MIME types, and belongs to the verified caller
 * BEFORE allowing the Firestore record to be published.
 */
export async function handleVerifyObject(
  authHeader: string | undefined,
  rawBody: unknown
): Promise<HandlerResult> {
  try {
    const parsed = verifyObjectSchema.safeParse(rawBody);
    if (!parsed.success) {
      return { status: 400, body: { error: 'Invalid verification request parameters.' } };
    }

    const mapping = resolveBucketMapping(parsed.data.bucket);
    if (!mapping) {
      return { status: 400, body: { error: 'Requested storage bucket is not permitted.' } };
    }
    const { logical, actual: actualBucket } = mapping;
    const { objectPath } = parsed.data;
    if (!isSafeObjectPath(objectPath)) {
      return { status: 400, body: { error: 'Invalid storage object path.' } };
    }

    const caller = await verifyBearerFirebaseToken(authHeader);
    const profile = await resolveTrustedProfile(caller);
    const segments = objectPath.split('/');

    // Verify caller owns the upload path (or is Admin)
    if (logical === 'course-materials') {
      if (segments[0] !== 'subjects' || segments.length < 4) {
        return { status: 400, body: { error: 'Invalid course material object path.' } };
      }
      if (profile.role !== 'admin' && segments[2] !== caller.uid) {
        return { status: 403, body: { error: 'You are not authorized to verify this material.' } };
      }
    } else if (logical === 'assignment-submissions') {
      if (segments[0] !== 'assignments' || segments.length < 4) {
        return { status: 400, body: { error: 'Invalid submission object path.' } };
      }
      if (profile.role !== 'admin' && segments[2] !== caller.uid) {
        return { status: 403, body: { error: 'You are not authorized to verify this submission.' } };
      }
    } else if (logical === 'certificates') {
      if (profile.role !== 'admin') {
        return { status: 403, body: { error: 'Only Administrators can verify certificates.' } };
      }
    } else {
      if (segments[0] !== 'users' || segments.length < 3) {
        return { status: 400, body: { error: 'Invalid profile image object path.' } };
      }
      if (profile.role !== 'admin' && segments[1] !== caller.uid) {
        return { status: 403, body: { error: 'You are not authorized to verify this profile image.' } };
      }
    }

    const dir = segments.slice(0, -1).join('/');
    const baseName = segments[segments.length - 1];
    const supabase = getSupabaseAdminClient();
    const { data: items, error } = await supabase.storage.from(actualBucket).list(dir, {
      limit: 50,
      search: baseName,
    });

    if (error) {
      return classifySupabaseError(error, `Unable to verify object in "${actualBucket}".`, actualBucket);
    }

    const matched = (items || []).find((item) => item.name === baseName);
    if (!matched) {
      return {
        status: 404,
        body: {
          code: 'OBJECT_NOT_FOUND',
          error: 'Upload verification failed: file was not found in Supabase Storage. Please try uploading again.',
        },
      };
    }

    const metadata = (matched.metadata || {}) as { size?: number; mimetype?: string };
    const actualSize = typeof metadata.size === 'number' ? metadata.size : undefined;
    const actualMime = typeof metadata.mimetype === 'string' ? metadata.mimetype.toLowerCase().trim() : '';
    const maxBytes = BUCKET_LIMITS_BYTES[logical];

    if (typeof actualSize === 'number') {
      if (actualSize <= 0) {
        await supabase.storage.from(actualBucket).remove([objectPath]).catch(() => {});
        return { status: 400, body: { error: 'Uploaded file is empty (0 bytes) and was removed.' } };
      }
      if (actualSize > maxBytes) {
        await supabase.storage.from(actualBucket).remove([objectPath]).catch(() => {});
        const maxMb = Math.round(maxBytes / (1024 * 1024));
        return {
          status: 413,
          body: { error: `Uploaded file exceeds the ${maxMb} MB limit and was removed.` },
        };
      }
    }

    const allowedMimes = getAllowedMimeTypesForBucket(logical);
    if (actualMime && actualMime !== 'application/octet-stream' && !allowedMimes.has(actualMime)) {
      await supabase.storage.from(actualBucket).remove([objectPath]).catch(() => {});
      return {
        status: 415,
        body: { error: `Uploaded file type (${actualMime}) is not allowed and was removed.` },
      };
    }

    return {
      status: 200,
      body: {
        verified: true,
        bucket: actualBucket,
        logicalBucket: logical,
        objectPath,
        fileSizeBytes: actualSize,
        mimeType: actualMime || parsed.data.expectedContentType || undefined,
      },
    };
  } catch (err) {
    return classifySupabaseError(err, 'Failed to verify uploaded file.');
  }
}

export async function handleSignedDownload(
  authHeader: string | undefined,
  rawBody: unknown
): Promise<HandlerResult> {
  try {
    const parsed = signedDownloadSchema.safeParse(rawBody);
    if (!parsed.success) {
      return { status: 400, body: { error: 'Invalid download request.' } };
    }
    const mapping = resolveBucketMapping(parsed.data.bucket);
    if (!mapping) {
      return { status: 400, body: { error: 'Requested storage bucket is not permitted.' } };
    }
    const { logical, actual: actualBucket } = mapping;
    const { objectPath, downloadFileName, disposition } = parsed.data;
    if (!isSafeObjectPath(objectPath)) {
      return { status: 400, body: { error: 'Invalid storage object path.' } };
    }

    const caller = await verifyBearerFirebaseToken(authHeader);
    const profile = await resolveTrustedProfile(caller);
    const segments = objectPath.split('/');

    if (logical === 'course-materials') {
      // Expected: subjects/{subjectId}/{facultyUid}/{file}
      if (segments[0] !== 'subjects' || segments.length < 4 || !safeIdRegex.test(segments[1])) {
        return { status: 400, body: { error: 'Invalid course material object path.' } };
      }
      const subjectId = segments[1];
      if (profile.role !== 'admin') {
        const subjectDoc = await getFirestoreDocAsUser(`subjects/${subjectId}`, caller.idToken);
        if (!subjectDoc) {
          return { status: 404, body: { error: 'Subject not found.' } };
        }
        if (isStaffRole(profile.role)) {
          if (!isAssignedToSubject(caller.uid, profile, subjectId, subjectDoc)) {
            return { status: 403, body: { error: 'You are not assigned to this subject.' } };
          }
        } else {
          // Student enrollment verification
          const courseId = String(subjectDoc.courseId || '');
          const enrollments = await queryFirestoreEqAsUser(
            'enrollments',
            'studentId',
            caller.uid,
            caller.idToken,
            50
          );
          const isEnrolled = enrollments.some(
            (enr) => String(enr.courseId || '') === courseId && String(enr.status || '') !== 'withdrawn'
          );
          if (!isEnrolled) {
            return {
              status: 403,
              body: { error: 'You must be enrolled in this course to access its materials.' },
            };
          }
        }
      }
    } else if (logical === 'assignment-submissions') {
      // Expected: assignments/{assignmentId}/{studentUid}/{file}
      if (segments[0] !== 'assignments' || segments.length < 4) {
        return { status: 400, body: { error: 'Invalid submission object path.' } };
      }
      const assignmentId = segments[1];
      const studentUid = segments[2];
      if (profile.role === 'student') {
        if (studentUid !== caller.uid) {
          return { status: 403, body: { error: 'You can only download your own submissions.' } };
        }
      } else if (isStaffRole(profile.role)) {
        const asgDoc = await getFirestoreDocAsUser(`assignments/${assignmentId}`, caller.idToken);
        if (!asgDoc || String(asgDoc.facultyId || '') !== caller.uid) {
          return { status: 403, body: { error: 'You are not authorized to access this submission.' } };
        }
      }
    } else if (logical === 'certificates') {
      // Expected: students/{studentUid}/{file}
      if (segments[0] !== 'students' || segments.length < 3) {
        return { status: 400, body: { error: 'Invalid certificate object path.' } };
      }
      const studentUid = segments[1];
      if (profile.role !== 'admin' && studentUid !== caller.uid) {
        return { status: 403, body: { error: 'You can only access your own certificates.' } };
      }
    } else {
      // profile-images: active verified users may view institutional avatars
      if (segments[0] !== 'users' || segments.length < 3) {
        return { status: 400, body: { error: 'Invalid profile image object path.' } };
      }
    }

    const supabase = getSupabaseAdminClient();
    const forceAttachment = disposition !== 'inline' && Boolean(downloadFileName);
    const safeDownload = forceAttachment ? sanitizeDownloadName(downloadFileName) : undefined;
    const { data, error } = await supabase.storage
      .from(actualBucket)
      .createSignedUrl(
        objectPath,
        300,
        safeDownload ? { download: safeDownload } : undefined
      );

    if (error || !data?.signedUrl) {
      return classifySupabaseError(
        error,
        'Requested file could not be located in Supabase Storage.',
        actualBucket
      );
    }

    return {
      status: 200,
      body: {
        bucket: actualBucket,
        objectPath,
        signedUrl: data.signedUrl,
        expiresIn: 300,
      },
    };
  } catch (err) {
    return classifySupabaseError(err, 'Failed to authorize signed download.');
  }
}

export async function handleDeleteObject(
  authHeader: string | undefined,
  rawBody: unknown
): Promise<HandlerResult> {
  try {
    const parsed = deleteObjectSchema.safeParse(rawBody);
    if (!parsed.success) {
      return { status: 400, body: { error: 'Invalid delete request.' } };
    }
    const mapping = resolveBucketMapping(parsed.data.bucket);
    if (!mapping) {
      return { status: 400, body: { error: 'Requested storage bucket is not permitted.' } };
    }
    const { logical, actual: actualBucket } = mapping;
    const { objectPath } = parsed.data;
    if (!isSafeObjectPath(objectPath)) {
      return { status: 400, body: { error: 'Invalid storage object path.' } };
    }

    const caller = await verifyBearerFirebaseToken(authHeader);
    const profile = await resolveTrustedProfile(caller);
    const segments = objectPath.split('/');

    if (logical === 'course-materials') {
      if (segments[0] !== 'subjects' || segments.length < 4) {
        return { status: 400, body: { error: 'Invalid course material object path.' } };
      }
      const ownerUid = segments[2];
      if (profile.role !== 'admin' && ownerUid !== caller.uid) {
        return { status: 403, body: { error: 'Only the uploading Staff member or Admin can delete this file.' } };
      }
    } else if (logical === 'assignment-submissions') {
      if (segments[0] !== 'assignments' || segments.length < 4) {
        return { status: 400, body: { error: 'Invalid submission object path.' } };
      }
      const ownerUid = segments[2];
      if (profile.role !== 'admin' && ownerUid !== caller.uid) {
        return { status: 403, body: { error: 'You can only delete your own submission files.' } };
      }
    } else if (logical === 'certificates') {
      if (profile.role !== 'admin') {
        return { status: 403, body: { error: 'Only Administrators can delete certificates.' } };
      }
    } else {
      // profile-images
      if (segments[0] !== 'users' || segments.length < 3) {
        return { status: 400, body: { error: 'Invalid profile image object path.' } };
      }
      const ownerUid = segments[1];
      if (profile.role !== 'admin' && ownerUid !== caller.uid) {
        return { status: 403, body: { error: 'You can only delete your own profile image.' } };
      }
    }

    const supabase = getSupabaseAdminClient();
    const { error } = await supabase.storage.from(actualBucket).remove([objectPath]);
    if (error) {
      return classifySupabaseError(error, 'Unable to remove object from Supabase Storage.', actualBucket);
    }

    return {
      status: 200,
      body: { ok: true, bucket: actualBucket, objectPath },
    };
  } catch (err) {
    return classifySupabaseError(err, 'Failed to delete object.');
  }
}
