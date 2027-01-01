import type { IncomingMessage, ServerResponse } from 'http';
import { handleBucketHealth } from '../_lib/storageHandlers';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method not allowed.' }));
    return;
  }
  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined;
  const result = await handleBucketHealth(authHeader);
  res.statusCode = result.status;
  res.end(JSON.stringify(result.body));
}
