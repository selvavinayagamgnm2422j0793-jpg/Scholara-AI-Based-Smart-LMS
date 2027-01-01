import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const LOGICAL_BUCKETS = [
  'course-materials',
  'assignment-submissions',
  'certificates',
  'profile-images',
] as const;

export type LogicalBucket = (typeof LOGICAL_BUCKETS)[number];

export const BUCKET_LIMITS_BYTES: Record<LogicalBucket, number> = {
  'course-materials': 25 * 1024 * 1024, // 25 MB
  'assignment-submissions': 15 * 1024 * 1024, // 15 MB
  certificates: 10 * 1024 * 1024, // 10 MB
  'profile-images': 5 * 1024 * 1024, // 5 MB
};

const safeBucketNameRegex = /^[a-z0-9][a-z0-9._-]{1,62}$/;

function cleanBucketEnv(raw: string | undefined, fallback: LogicalBucket): string {
  const value = (raw || '').trim();
  if (!value) return fallback;
  return safeBucketNameRegex.test(value) ? value : fallback;
}

export function getResolvedBuckets(): Record<LogicalBucket, string> {
  return {
    'course-materials': cleanBucketEnv(process.env.SUPABASE_MATERIALS_BUCKET, 'course-materials'),
    'assignment-submissions': cleanBucketEnv(process.env.SUPABASE_ASSIGNMENTS_BUCKET, 'assignment-submissions'),
    certificates: 'certificates',
    'profile-images': 'profile-images',
  };
}

export function resolveBucketMapping(requestedBucket: string): { logical: LogicalBucket; actual: string } | null {
  const trimmed = requestedBucket.trim();
  const map = getResolvedBuckets();
  for (const logical of LOGICAL_BUCKETS) {
    if (trimmed === logical || trimmed === map[logical]) {
      return { logical, actual: map[logical] };
    }
  }
  return null;
}

export const EDUCATIONAL_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/rtf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'audio/mpeg',
  'audio/wav',
  'audio/mp4',
  'audio/x-m4a',
  'application/zip',
  'application/x-zip-compressed',
]);

export const IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

export const CERTIFICATE_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

export function getAllowedMimeTypesForBucket(logical: LogicalBucket): Set<string> {
  if (logical === 'profile-images') return IMAGE_MIME_TYPES;
  if (logical === 'certificates') return CERTIFICATE_MIME_TYPES;
  return EDUCATIONAL_MIME_TYPES;
}

export function getSupabaseConfigStatus(): {
  configured: boolean;
  missing: string[];
  invalidBuckets: string[];
  bucketMap: Record<LogicalBucket, string>;
} {
  const missing: string[] = [];
  const invalidBuckets: string[] = [];
  const supabaseUrl = (process.env.SUPABASE_URL || '').trim();
  const secretKey = (process.env.SUPABASE_SECRET_KEY || '').trim();
  if (!supabaseUrl) missing.push('SUPABASE_URL');
  if (!secretKey) missing.push('SUPABASE_SECRET_KEY');

  const rawMaterials = (process.env.SUPABASE_MATERIALS_BUCKET || '').trim();
  const rawAssignments = (process.env.SUPABASE_ASSIGNMENTS_BUCKET || '').trim();
  if (rawMaterials && !safeBucketNameRegex.test(rawMaterials)) {
    invalidBuckets.push('SUPABASE_MATERIALS_BUCKET');
  }
  if (rawAssignments && !safeBucketNameRegex.test(rawAssignments)) {
    invalidBuckets.push('SUPABASE_ASSIGNMENTS_BUCKET');
  }

  return {
    configured: missing.length === 0 && invalidBuckets.length === 0,
    missing,
    invalidBuckets,
    bucketMap: getResolvedBuckets(),
  };
}

let cachedClient: SupabaseClient | null = null;
let cachedSignature = '';

export function getSupabaseAdminClient(): SupabaseClient {
  const status = getSupabaseConfigStatus();
  if (status.missing.length > 0) {
    const err = new Error(
      `Supabase Storage is not configured on the server. Missing environment variables: ${status.missing.join(', ')}.`
    );
    (err as { statusCode?: number }).statusCode = 503;
    throw err;
  }
  if (status.invalidBuckets.length > 0) {
    const err = new Error(
      `Invalid Supabase bucket environment variable name(s): ${status.invalidBuckets.join(', ')}.`
    );
    (err as { statusCode?: number }).statusCode = 503;
    throw err;
  }

  const supabaseUrl = process.env.SUPABASE_URL!.trim().replace(/\/+$/, '');
  const secretKey = process.env.SUPABASE_SECRET_KEY!.trim();
  try {
    const parsed = new URL(supabaseUrl);
    if (parsed.protocol !== 'https:') {
      throw new Error('SUPABASE_URL must use https://');
    }
  } catch {
    const err = new Error('SUPABASE_URL is invalid. Expected an https:// Supabase project URL.');
    (err as { statusCode?: number }).statusCode = 503;
    throw err;
  }

  const sig = `${supabaseUrl}:${secretKey.length}`;
  if (cachedClient && cachedSignature === sig) {
    return cachedClient;
  }

  cachedClient = createClient(supabaseUrl, secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  cachedSignature = sig;
  return cachedClient;
}
