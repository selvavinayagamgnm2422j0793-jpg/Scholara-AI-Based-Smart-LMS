export const LOGICAL_BUCKETS = [
  'course-materials',
  'assignment-submissions',
  'certificates',
  'profile-images',
] as const;

export type LogicalBucket = (typeof LOGICAL_BUCKETS)[number];

export interface HandlerResult {
  status: number;
  body: Record<string, unknown>;
}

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

export interface SupabaseConfigStatus {
  configured: boolean;
  missing: string[];
  invalidBuckets: string[];
  invalidConfig: string[];
  bucketMap: Record<LogicalBucket, string>;
}

export function getSupabaseConfigStatus(): SupabaseConfigStatus {
  const missing: string[] = [];
  const invalidBuckets: string[] = [];
  const invalidConfig: string[] = [];
  const supabaseUrl = (process.env.SUPABASE_URL || '').trim();
  const secretKey = (process.env.SUPABASE_SECRET_KEY || '').trim();

  if (!supabaseUrl) {
    missing.push('SUPABASE_URL');
  } else {
    try {
      const parsed = new URL(supabaseUrl);
      if (parsed.protocol !== 'https:') {
        invalidConfig.push('SUPABASE_URL');
      }
    } catch {
      invalidConfig.push('SUPABASE_URL');
    }
  }

  if (!secretKey) {
    missing.push('SUPABASE_SECRET_KEY');
  } else if (secretKey.startsWith('sb_publishable_')) {
    invalidConfig.push('SUPABASE_SECRET_KEY');
  }

  const rawMaterials = (process.env.SUPABASE_MATERIALS_BUCKET || '').trim();
  const rawAssignments = (process.env.SUPABASE_ASSIGNMENTS_BUCKET || '').trim();
  if (rawMaterials && !safeBucketNameRegex.test(rawMaterials)) {
    invalidBuckets.push('SUPABASE_MATERIALS_BUCKET');
  }
  if (rawAssignments && !safeBucketNameRegex.test(rawAssignments)) {
    invalidBuckets.push('SUPABASE_ASSIGNMENTS_BUCKET');
  }

  return {
    configured: missing.length === 0 && invalidBuckets.length === 0 && invalidConfig.length === 0,
    missing,
    invalidBuckets,
    invalidConfig,
    bucketMap: getResolvedBuckets(),
  };
}

/**
 * Dependency-free storage configuration status handler so GET /api/storage/status
 * never loads firebase-admin, zod, or @supabase/supabase-js at cold start.
 */
export function handleStorageStatus(): HandlerResult {
  const cfg = getSupabaseConfigStatus();
  return {
    status: 200,
    body: {
      provider: 'supabase',
      configured: cfg.configured,
      missing: cfg.missing,
      invalidBuckets: cfg.invalidBuckets,
      invalidConfig: cfg.invalidConfig,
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
