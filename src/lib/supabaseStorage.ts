import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { auth } from './firebase';
import type { StudyMaterial } from '../types/lms';

export const SUPABASE_BUCKETS = {
  materials: 'course-materials',
  submissions: 'assignment-submissions',
  certificates: 'certificates',
  profileImages: 'profile-images',
} as const;

export type SupabaseBucketName = (typeof SUPABASE_BUCKETS)[keyof typeof SUPABASE_BUCKETS];

export const MAX_MATERIAL_FILE_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_SUBMISSION_FILE_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_PROFILE_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

interface AllowedFormat {
  extensions: string[];
  mimeTypes: string[];
  fileType: StudyMaterial['fileType'];
  label: string;
}

export const ALLOWED_MATERIAL_FORMATS: AllowedFormat[] = [
  { extensions: ['.pdf'], mimeTypes: ['application/pdf'], fileType: 'pdf', label: 'PDF Document' },
  {
    extensions: ['.doc', '.docx', '.rtf'],
    mimeTypes: [
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/rtf',
    ],
    fileType: 'doc',
    label: 'Word / Rich Text Document',
  },
  {
    extensions: ['.ppt', '.pptx'],
    mimeTypes: [
      'application/vnd.ms-powerpoint',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    ],
    fileType: 'ppt',
    label: 'PowerPoint Presentation',
  },
  {
    extensions: ['.txt', '.md'],
    mimeTypes: ['text/plain', 'text/markdown'],
    fileType: 'txt',
    label: 'Text / Markdown Note',
  },
  {
    extensions: ['.xls', '.xlsx', '.csv'],
    mimeTypes: [
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'text/csv',
    ],
    fileType: 'spreadsheet',
    label: 'Spreadsheet / CSV Data',
  },
  {
    extensions: ['.png', '.jpg', '.jpeg', '.webp', '.gif'],
    mimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
    fileType: 'image',
    label: 'Image',
  },
  {
    extensions: ['.mp4', '.webm', '.mov'],
    mimeTypes: ['video/mp4', 'video/webm', 'video/quicktime'],
    fileType: 'video',
    label: 'Video',
  },
  {
    extensions: ['.mp3', '.wav', '.m4a'],
    mimeTypes: ['audio/mpeg', 'audio/wav', 'audio/mp4', 'audio/x-m4a'],
    fileType: 'audio',
    label: 'Audio',
  },
  {
    extensions: ['.zip'],
    mimeTypes: ['application/zip', 'application/x-zip-compressed'],
    fileType: 'archive',
    label: 'ZIP Archive',
  },
];

export const MATERIAL_ACCEPT_ATTRIBUTE = ALLOWED_MATERIAL_FORMATS.flatMap((f) => f.extensions).join(',');
export const PROFILE_IMAGE_ACCEPT = '.png,.jpg,.jpeg,.webp,.gif';

const EXTENSION_MIME_FALLBACK: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.rtf': 'application/rtf',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.csv': 'text/csv',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.zip': 'application/zip',
};

const env = import.meta.env;
const clientSupabaseUrl = (env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
const clientSupabaseKey = (env.VITE_SUPABASE_PUBLISHABLE_KEY || '').trim();

let browserSupabase: SupabaseClient | null = null;

/**
 * Browser Supabase client configured strictly for Storage (no Supabase Auth).
 * Uses only the public VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.
 */
export function getSupabaseBrowserClient(): SupabaseClient | null {
  if (!clientSupabaseUrl || !clientSupabaseKey) return null;
  if (!browserSupabase) {
    browserSupabase = createClient(clientSupabaseUrl, clientSupabaseKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }
  return browserSupabase;
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getFileExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  return idx >= 0 ? fileName.slice(idx).toLowerCase() : '';
}

export interface FileValidationResult {
  ok: boolean;
  error?: string;
  detectedType?: StudyMaterial['fileType'];
  contentType?: string;
}

export function validateEducationalFile(file: File, maxBytes = MAX_MATERIAL_FILE_BYTES): FileValidationResult {
  if (!file) return { ok: false, error: 'Please select a file.' };
  if (file.size <= 0) return { ok: false, error: 'The selected file is empty (0 bytes).' };
  if (file.size > maxBytes) {
    const limitMb = Math.round(maxBytes / (1024 * 1024));
    return { ok: false, error: `File size (${formatFileSize(file.size)}) exceeds the ${limitMb} MB limit.` };
  }
  const ext = getFileExtension(file.name);
  const matchedByExt = ALLOWED_MATERIAL_FORMATS.find((f) => f.extensions.includes(ext));
  const rawMime = (file.type || '').toLowerCase();
  const matchedByMime = rawMime
    ? ALLOWED_MATERIAL_FORMATS.find((f) => f.mimeTypes.includes(rawMime))
    : undefined;
  if (!matchedByExt && !matchedByMime) {
    return {
      ok: false,
      error: `Unsupported file format "${ext || rawMime || 'unknown'}". Allowed: PDF, DOC, DOCX, PPT, PPTX, TXT, MD, RTF, XLS, XLSX, CSV, PNG, JPG, WEBP, GIF, MP4, WEBM, MOV, MP3, WAV, M4A, ZIP.`,
    };
  }
  const format = matchedByExt || matchedByMime!;
  if (matchedByExt && rawMime && rawMime !== 'application/octet-stream' && !matchedByExt.mimeTypes.includes(rawMime)) {
    const benignText = matchedByExt.fileType === 'txt' || ext === '.csv';
    if (!benignText) {
      return { ok: false, error: `File MIME type (${rawMime}) does not match extension (${ext}).` };
    }
  }
  const contentType =
    (rawMime && rawMime !== 'application/octet-stream' && format.mimeTypes.includes(rawMime)
      ? rawMime
      : EXTENSION_MIME_FALLBACK[ext]) || format.mimeTypes[0];
  return { ok: true, detectedType: format.fileType, contentType };
}

export function validateProfileImageFile(file: File): FileValidationResult {
  if (!file) return { ok: false, error: 'Please select an image file.' };
  if (file.size <= 0) return { ok: false, error: 'Selected image is empty.' };
  if (file.size > MAX_PROFILE_IMAGE_BYTES) {
    return { ok: false, error: `Image size (${formatFileSize(file.size)}) exceeds the 5 MB limit.` };
  }
  const allowed = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
  const mime = (file.type || '').toLowerCase();
  if (!allowed.includes(mime)) {
    return { ok: false, error: 'Profile image must be PNG, JPEG, WEBP, or GIF.' };
  }
  return { ok: true, detectedType: 'image', contentType: mime };
}

export function isValidHttpsUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1200) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && Boolean(parsed.hostname) && parsed.hostname.includes('.');
  } catch {
    return false;
  }
}

export function buildPermanentStorageRef(bucket: SupabaseBucketName, objectPath: string): string {
  return `supabase://${bucket}/${objectPath}`;
}

export function isSupabaseStoredUrl(fileUrl?: string): boolean {
  return Boolean(fileUrl && fileUrl.startsWith('supabase://'));
}

export function parseSupabaseRef(fileUrl?: string): { bucket: SupabaseBucketName; objectPath: string } | null {
  if (!fileUrl || !fileUrl.startsWith('supabase://')) return null;
  const rest = fileUrl.slice('supabase://'.length);
  const slashIdx = rest.indexOf('/');
  if (slashIdx <= 0) return null;
  const bucket = rest.slice(0, slashIdx) as SupabaseBucketName;
  const objectPath = rest.slice(slashIdx + 1);
  if (!objectPath) return null;
  return { bucket, objectPath };
}

export interface StorageStatusInfo {
  configured: boolean;
  missing: string[];
  invalidBuckets?: string[];
  clientConfigured: boolean;
  bucketNames?: Record<string, string>;
}

export interface BucketHealthEntry {
  logical: string;
  bucketName: string;
  exists: boolean;
  isPrivate: boolean | null;
  maxLimitMb: number;
}

export interface BucketHealthReport {
  allReady: boolean;
  buckets: BucketHealthEntry[];
}

export async function checkSupabaseStorageStatus(): Promise<StorageStatusInfo> {
  const clientMissing: string[] = [];
  if (!clientSupabaseUrl) clientMissing.push('VITE_SUPABASE_URL');
  if (!clientSupabaseKey) clientMissing.push('VITE_SUPABASE_PUBLISHABLE_KEY');

  try {
    const res = await fetch('/api/storage/status', { method: 'GET', cache: 'no-store' });
    if (!res.ok) {
      return {
        configured: false,
        missing: ['SERVER_STORAGE_API', ...clientMissing],
        clientConfigured: clientMissing.length === 0,
      };
    }
    const data = (await res.json()) as {
      configured?: boolean;
      missing?: string[];
      invalidBuckets?: string[];
      bucketNames?: Record<string, string>;
    };
    const serverMissing = Array.isArray(data.missing) ? data.missing : [];
    const invalidBuckets = Array.isArray(data.invalidBuckets) ? data.invalidBuckets : [];
    const allMissing = [...serverMissing, ...clientMissing];
    return {
      configured: Boolean(data.configured) && clientMissing.length === 0,
      missing: allMissing,
      invalidBuckets,
      clientConfigured: clientMissing.length === 0,
      bucketNames: data.bucketNames,
    };
  } catch {
    return {
      configured: false,
      missing: ['STORAGE_API_UNREACHABLE', ...clientMissing],
      clientConfigured: clientMissing.length === 0,
    };
  }
}

export async function checkBucketHealth(): Promise<BucketHealthReport> {
  const idToken = await getFirebaseIdTokenOrThrow();
  const res = await fetch('/api/storage/health', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });
  const data = (await res.json().catch(() => ({}))) as BucketHealthReport & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Unable to check bucket health (HTTP ${res.status}).`);
  }
  return data;
}

async function getFirebaseIdTokenOrThrow(): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in to upload or access files.');
  }
  return user.getIdToken();
}

export interface SignedUploadResponse {
  bucket: SupabaseBucketName;
  objectPath: string;
  signedUrl: string;
  token: string;
  expiresIn: number;
}

export interface DirectUploadHandle {
  cancel: () => void;
  promise: Promise<{
    bucket: SupabaseBucketName;
    objectPath: string;
    permanentUrl: string;
    fileName: string;
    contentType: string;
    sizeBytes: number;
  }>;
}

/**
 * Authorizes an upload with the backend API (Firebase ID token + role/subject/assignment check)
 * and uploads the file DIRECTLY from the browser to Supabase's signed upload URL with live progress.
 */
export function startSupabaseDirectUpload(params: {
  bucket: SupabaseBucketName;
  file: File;
  contentType: string;
  subjectId?: string;
  assignmentId?: string;
  studentId?: string;
  onProgress?: (pct: number, bytesTransferred: number, totalBytes: number) => void;
}): DirectUploadHandle {
  let xhr: XMLHttpRequest | null = null;
  let canceled = false;

  const cancel = () => {
    canceled = true;
    if (xhr) {
      xhr.abort();
      xhr = null;
    }
  };

  const promise = (async () => {
    const idToken = await getFirebaseIdTokenOrThrow();
    if (canceled) throw new Error('Upload canceled.');

    // 1. Request short-lived signed upload URL from verified backend
    const authRes = await fetch('/api/storage/signed-upload', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        bucket: params.bucket,
        fileName: params.file.name.slice(0, 200),
        contentType: params.contentType,
        fileSizeBytes: params.file.size,
        subjectId: params.subjectId,
        assignmentId: params.assignmentId,
        studentId: params.studentId,
      }),
    });

    const authData = (await authRes.json().catch(() => ({}))) as SignedUploadResponse & { error?: string };
    if (!authRes.ok || !authData.signedUrl || !authData.objectPath) {
      throw new Error(authData.error || `Unable to authorize upload (HTTP ${authRes.status}).`);
    }
    if (canceled) throw new Error('Upload canceled.');

    // 2. Upload file bytes directly to Supabase Storage (no proxying through Vercel functions)
    await new Promise<void>((resolve, reject) => {
      const request = new XMLHttpRequest();
      xhr = request;
      request.open('PUT', authData.signedUrl, true);
      request.setRequestHeader('Content-Type', params.contentType);
      request.setRequestHeader('x-upsert', 'false');

      request.upload.onprogress = (ev) => {
        if (ev.lengthComputable) {
          const pct = Math.round((ev.loaded / ev.total) * 100);
          params.onProgress?.(pct, ev.loaded, ev.total);
        }
      };

      request.onload = () => {
        xhr = null;
        if (request.status >= 200 && request.status < 300) {
          params.onProgress?.(100, params.file.size, params.file.size);
          resolve();
        } else {
          let detail = `HTTP ${request.status}`;
          try {
            const parsed = JSON.parse(request.responseText) as { message?: string; error?: string };
            if (parsed.message || parsed.error) detail = `${detail}: ${parsed.message || parsed.error}`;
          } catch {
            // keep status only
          }
          reject(new Error(`Direct upload to Supabase Storage failed (${detail}).`));
        }
      };

      request.onerror = () => {
        xhr = null;
        reject(new Error('Network error while uploading directly to Supabase Storage.'));
      };

      request.onabort = () => {
        xhr = null;
        reject(new Error('Upload was canceled before finishing.'));
      };

      request.send(params.file);
    });

    return {
      bucket: authData.bucket,
      objectPath: authData.objectPath,
      permanentUrl: buildPermanentStorageRef(authData.bucket, authData.objectPath),
      fileName: params.file.name.slice(0, 200),
      contentType: params.contentType,
      sizeBytes: params.file.size,
    };
  })();

  return {
    cancel,
    promise: promise.then(async (uploaded) => {
      // 3. Verify uploaded object exists in private Supabase bucket before allowing Firestore publish
      const idToken = await getFirebaseIdTokenOrThrow();
      const verifyRes = await fetch('/api/storage/verify-object', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          bucket: uploaded.bucket,
          objectPath: uploaded.objectPath,
          expectedContentType: uploaded.contentType,
        }),
      });
      const verifyData = (await verifyRes.json().catch(() => ({}))) as {
        verified?: boolean;
        fileSizeBytes?: number;
        mimeType?: string;
        error?: string;
      };
      if (!verifyRes.ok || !verifyData.verified) {
        throw new Error(
          verifyData.error || `Uploaded file verification failed (HTTP ${verifyRes.status}).`
        );
      }
      return {
        ...uploaded,
        sizeBytes: verifyData.fileSizeBytes ?? uploaded.sizeBytes,
        contentType: verifyData.mimeType || uploaded.contentType,
      };
    }),
  };
}

/**
 * Checks whether a study material can be safely previewed inline inside the browser modal.
 */
export function canPreviewMaterialInline(m: Pick<StudyMaterial, 'fileType' | 'mimeType' | 'fileUrl'>): boolean {
  const mime = (m.mimeType || '').toLowerCase();
  if (m.fileType === 'pdf' || mime === 'application/pdf') return true;
  if (m.fileType === 'image' || mime.startsWith('image/')) return true;
  if (m.fileType === 'video' || mime.startsWith('video/')) return true;
  if (m.fileType === 'audio' || mime.startsWith('audio/')) return true;
  if (m.fileType === 'txt' || mime === 'text/plain' || mime === 'text/markdown') return true;
  return false;
}

/**
 * Requests a short-lived signed download/view URL (5 minutes) from the backend
 * after verifying Firebase ID token, role, subject assignment, or student enrollment.
 */
export async function requestSignedDownloadUrl(params: {
  bucket: string;
  objectPath: string;
  downloadFileName?: string;
  disposition?: 'inline' | 'attachment';
}): Promise<string> {
  const idToken = await getFirebaseIdTokenOrThrow();
  const res = await fetch('/api/storage/signed-download', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as { signedUrl?: string; error?: string };
  if (!res.ok || !data.signedUrl) {
    throw new Error(data.error || `Unable to generate authorized link (HTTP ${res.status}).`);
  }
  return data.signedUrl;
}

/**
 * Opens or downloads either a Supabase private-bucket object (via short-lived signed URL)
 * or an external HTTPS resource link.
 */
export async function openMaterialResource(params: {
  fileUrl?: string;
  storageBucket?: string;
  bucketName?: string;
  storagePath?: string;
  fileName?: string;
  mode: 'view' | 'download';
}): Promise<void> {
  let targetUrl = '';
  const ref = parseSupabaseRef(params.fileUrl);
  const bucket = params.bucketName || params.storageBucket || ref?.bucket || '';
  const objectPath = params.storagePath || ref?.objectPath || '';

  if (bucket && objectPath && !objectPath.startsWith('materials/')) {
    targetUrl = await requestSignedDownloadUrl({
      bucket,
      objectPath,
      disposition: params.mode === 'download' ? 'attachment' : 'inline',
      downloadFileName: params.mode === 'download' ? params.fileName || 'material' : undefined,
    });
  } else if (params.fileUrl && params.fileUrl.startsWith('https://')) {
    targetUrl = params.fileUrl;
  } else {
    throw new Error('This resource does not have a valid Supabase Storage path or HTTPS link.');
  }

  const anchor = document.createElement('a');
  anchor.href = targetUrl;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  if (params.mode === 'download' && params.fileName) {
    anchor.download = params.fileName;
  }
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

export async function deleteSupabaseObject(bucket: string, objectPath: string): Promise<void> {
  if (!bucket || !objectPath) return;
  const idToken = await getFirebaseIdTokenOrThrow();
  const res = await fetch('/api/storage/delete', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ bucket, objectPath }),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Unable to delete file from Supabase Storage (HTTP ${res.status}).`);
  }
}
