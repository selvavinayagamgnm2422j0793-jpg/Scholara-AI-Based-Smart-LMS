import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getApp, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';

const BOOTSTRAPPED_ADMIN_EMAIL = 'selvavinayagam603@gmail.com';
const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));

interface PublicFirebaseConfig {
  projectId: string;
  databaseId: string;
}

function loadFirebaseConfig(): PublicFirebaseConfig {
  let fileProjectId = '';
  let fileDatabaseId = '';
  try {
    const candidates = [
      path.resolve(process.cwd(), 'firebase-applet-config.json'),
      path.resolve(process.cwd(), '..', 'firebase-applet-config.json'),
      path.resolve(MODULE_DIR, '..', '..', 'firebase-applet-config.json'),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        const raw = JSON.parse(fs.readFileSync(candidate, 'utf-8')) as {
          projectId?: string;
          firestoreDatabaseId?: string;
        };
        fileProjectId = raw.projectId || '';
        fileDatabaseId = raw.firestoreDatabaseId || '';
        break;
      }
    }
  } catch {
    // Fallback to environment variables below
  }

  const projectId = (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    fileProjectId
  ).trim();
  const databaseId = (
    process.env.FIREBASE_FIRESTORE_DATABASE_ID ||
    process.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID ||
    fileDatabaseId ||
    '(default)'
  ).trim();

  return { projectId, databaseId };
}

function createConfigError(message: string): Error {
  const err = new Error(message);
  (err as { statusCode?: number }).statusCode = 503;
  return err;
}

function getAdminApp(): App {
  const { projectId } = loadFirebaseConfig();
  if (!projectId) {
    throw createConfigError('Firebase projectId is not configured on the server.');
  }
  if (getApps().length > 0) {
    return getApp();
  }
  // Project-ID-only initialization for stateless verifyIdToken() — requires no IAM or service account key.
  return initializeApp({ projectId });
}

export interface VerifiedCaller {
  uid: string;
  email: string;
  emailVerified: boolean;
  idToken: string;
  decoded: DecodedIdToken;
  isBootstrappedAdmin: boolean;
}

export async function verifyBearerFirebaseToken(authHeader?: string): Promise<VerifiedCaller> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    const err = new Error('Authentication required. Please sign in.');
    (err as { statusCode?: number }).statusCode = 401;
    throw err;
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 4096) {
    const err = new Error('Invalid authentication token.');
    (err as { statusCode?: number }).statusCode = 401;
    throw err;
  }

  const app = getAdminApp();
  let decoded: DecodedIdToken;
  try {
    decoded = await getAuth(app).verifyIdToken(idToken);
  } catch {
    const err = new Error('Session expired or invalid Firebase ID token. Please sign in again.');
    (err as { statusCode?: number }).statusCode = 401;
    throw err;
  }

  const email = (decoded.email || '').trim().toLowerCase();
  const emailVerified = Boolean(decoded.email_verified);

  return {
    uid: decoded.uid,
    email,
    emailVerified,
    idToken,
    decoded,
    isBootstrappedAdmin: emailVerified && email === BOOTSTRAPPED_ADMIN_EMAIL,
  };
}

// Convert Firestore REST typed value to plain JS value
function parseFirestoreValue(value: Record<string, unknown>): unknown {
  if ('stringValue' in value) return String(value.stringValue);
  if ('booleanValue' in value) return Boolean(value.booleanValue);
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return Number(value.doubleValue);
  if ('nullValue' in value) return null;
  if ('timestampValue' in value) return String(value.timestampValue);
  if ('arrayValue' in value) {
    const arr = (value.arrayValue as { values?: Array<Record<string, unknown>> })?.values || [];
    return arr.map((item) => parseFirestoreValue(item));
  }
  if ('mapValue' in value) {
    const fields = (value.mapValue as { fields?: Record<string, Record<string, unknown>> })?.fields || {};
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = parseFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

function parseFirestoreDoc(docJson: { fields?: Record<string, Record<string, unknown>> }): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!docJson?.fields) return out;
  for (const [k, v] of Object.entries(docJson.fields)) {
    out[k] = parseFirestoreValue(v);
  }
  return out;
}

/**
 * Reads a Firestore document via REST API using the caller's own verified Firebase ID token,
 * so Firestore Security Rules remain enforced without requiring Admin IAM permissions.
 */
export async function getFirestoreDocAsUser(
  docPath: string,
  idToken: string
): Promise<Record<string, unknown> | null> {
  const { projectId, databaseId } = loadFirebaseConfig();
  if (!projectId) {
    throw createConfigError('Firebase projectId is not configured on the server.');
  }
  const cleanPath = docPath.replace(/^\/+/, '');
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/${cleanPath.split('/').map(encodeURIComponent).join('/')}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    const err = new Error(`Unable to verify Firestore record (${res.status}).`);
    (err as { statusCode?: number }).statusCode = res.status === 403 ? 403 : 502;
    throw err;
  }
  const data = (await res.json()) as { fields?: Record<string, Record<string, unknown>> };
  return parseFirestoreDoc(data);
}

/**
 * Queries a Firestore collection by a single string equality filter using the caller's own
 * verified Firebase ID token so Firestore Security Rules remain enforced.
 */
export async function queryFirestoreEqAsUser(
  collectionId: string,
  fieldPath: string,
  stringValue: string,
  idToken: string,
  maxLimit = 50
): Promise<Array<Record<string, unknown>>> {
  const { projectId, databaseId } = loadFirebaseConfig();
  if (!projectId) {
    throw createConfigError('Firebase projectId is not configured on the server.');
  }
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents:runQuery`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId }],
        where: {
          fieldFilter: {
            field: { fieldPath },
            op: 'EQUAL',
            value: { stringValue },
          },
        },
        limit: maxLimit,
      },
    }),
  });
  if (!res.ok) {
    const err = new Error(`Unable to verify Firestore query (${res.status}).`);
    (err as { statusCode?: number }).statusCode = res.status === 403 ? 403 : 502;
    throw err;
  }
  const rows = (await res.json()) as Array<{ document?: { fields?: Record<string, Record<string, unknown>> } }>;
  return rows
    .filter((r) => Boolean(r.document))
    .map((r) => parseFirestoreDoc(r.document!));
}
