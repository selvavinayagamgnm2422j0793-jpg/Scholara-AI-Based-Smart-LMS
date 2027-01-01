import type { IncomingMessage, ServerResponse } from 'node:http';

const MAX_JSON_BODY_BYTES = 1024 * 1024; // 1 MB

export interface VercelLikeRequest extends IncomingMessage {
  body?: unknown;
}

export function redactSecrets(raw: string): string {
  return raw
    .replace(/sb_secret_[A-Za-z0-9_-]+/g, '[redacted]')
    .replace(/sb_publishable_[A-Za-z0-9_-]+/g, '[redacted]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]')
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[redacted]');
}

export function sendJson(res: ServerResponse, status: number, body: Record<string, unknown>): void {
  if (res.headersSent) return;
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

export function logApiError(route: string, err: unknown): void {
  const message = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  console.error(`[${route}]`, redactSecrets(message));
}

export async function readJsonBody(
  req: VercelLikeRequest
): Promise<{ ok: true; data: unknown } | { ok: false; status: number; error: string }> {
  // Vercel's Node.js runtime may pre-parse JSON into req.body
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      if (!req.body.trim()) return { ok: true, data: {} };
      try {
        return { ok: true, data: JSON.parse(req.body) };
      } catch {
        return { ok: false, status: 400, error: 'Malformed JSON request body.' };
      }
    }
    if (Buffer.isBuffer(req.body)) {
      if (req.body.length > MAX_JSON_BODY_BYTES) {
        return { ok: false, status: 413, error: 'Request body is too large.' };
      }
      const text = req.body.toString('utf-8').trim();
      if (!text) return { ok: true, data: {} };
      try {
        return { ok: true, data: JSON.parse(text) };
      } catch {
        return { ok: false, status: 400, error: 'Malformed JSON request body.' };
      }
    }
    return { ok: true, data: req.body };
  }

  // Fallback: read directly from the IncomingMessage stream
  if (req.readableEnded) {
    return { ok: true, data: {} };
  }

  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;

    req.on('data', (chunk: Buffer | string) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > MAX_JSON_BODY_BYTES) {
        settled = true;
        resolve({ ok: false, status: 413, error: 'Request body is too large.' });
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString('utf-8').trim();
      if (!raw) {
        resolve({ ok: true, data: {} });
        return;
      }
      try {
        resolve({ ok: true, data: JSON.parse(raw) });
      } catch {
        resolve({ ok: false, status: 400, error: 'Malformed JSON request body.' });
      }
    });

    req.on('error', () => {
      if (settled) return;
      settled = true;
      resolve({ ok: false, status: 400, error: 'Unable to read request body.' });
    });
  });
}
