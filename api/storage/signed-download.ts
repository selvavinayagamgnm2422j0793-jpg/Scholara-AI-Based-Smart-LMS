import type { ServerResponse } from 'node:http';
import { logApiError, readJsonBody, sendJson, type VercelLikeRequest } from '../_lib/http.js';
import { handleSignedDownload } from '../_lib/storageHandlers.js';

export default async function handler(req: VercelLikeRequest, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }
  try {
    const parsedBody = await readJsonBody(req);
    if (!parsedBody.ok) {
      sendJson(res, parsedBody.status, { error: parsedBody.error });
      return;
    }
    const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined;
    const result = await handleSignedDownload(authHeader, parsedBody.data);
    sendJson(res, result.status, result.body);
  } catch (err) {
    logApiError('POST /api/storage/signed-download', err);
    sendJson(res, 500, { error: 'Failed to authorize signed download.' });
  }
}
