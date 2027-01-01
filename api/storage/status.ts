import type { IncomingMessage, ServerResponse } from 'node:http';
import { logApiError, sendJson } from '../_lib/http.js';
import { handleStorageStatus } from '../_lib/supabaseConfig.js';

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }
  try {
    const result = handleStorageStatus();
    sendJson(res, result.status, result.body);
  } catch (err) {
    logApiError('GET /api/storage/status', err);
    sendJson(res, 500, {
      provider: 'supabase',
      configured: false,
      error: 'Unable to read storage configuration status.',
    });
  }
}
