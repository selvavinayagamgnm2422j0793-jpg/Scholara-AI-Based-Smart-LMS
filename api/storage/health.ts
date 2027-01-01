import type { IncomingMessage, ServerResponse } from 'node:http';
import { logApiError, sendJson } from '../_lib/http.js';
import { handleBucketHealth } from '../_lib/storageHandlers.js';

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }
  try {
    const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined;
    const result = await handleBucketHealth(authHeader);
    sendJson(res, result.status, result.body);
  } catch (err) {
    logApiError('POST /api/storage/health', err);
    sendJson(res, 500, { error: 'Failed to check Supabase bucket health.' });
  }
}
