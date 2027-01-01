import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  BUCKET_LIMITS_BYTES,
  LOGICAL_BUCKETS,
  getResolvedBuckets,
  getSupabaseConfigStatus,
  resolveBucketMapping,
  type LogicalBucket,
} from './supabaseConfig.js';

export {
  BUCKET_LIMITS_BYTES,
  LOGICAL_BUCKETS,
  getResolvedBuckets,
  getSupabaseConfigStatus,
  resolveBucketMapping,
  type LogicalBucket,
};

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
  if (status.invalidConfig.includes('SUPABASE_URL')) {
    const err = new Error('SUPABASE_URL is invalid. Expected an https:// Supabase project URL.');
    (err as { statusCode?: number }).statusCode = 503;
    throw err;
  }
  if (status.invalidConfig.includes('SUPABASE_SECRET_KEY')) {
    const err = new Error(
      'SUPABASE_SECRET_KEY must be a server-side Supabase secret key, not a publishable key.'
    );
    (err as { statusCode?: number }).statusCode = 503;
    throw err;
  }

  const supabaseUrl = process.env.SUPABASE_URL!.trim().replace(/\/+$/, '');
  const secretKey = process.env.SUPABASE_SECRET_KEY!.trim();

  const sig = `${supabaseUrl}:${secretKey.length}:${secretKey.slice(-6)}`;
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
