import {
  deleteObject,
  getDownloadURL,
  ref as storageRef,
  uploadBytesResumable,
  type UploadTask,
} from 'firebase/storage';
import { FIREBASE_STORAGE_BUCKET, storage } from './firebase';
import type { StudyMaterial } from '../types/lms';

export const MAX_MATERIAL_FILE_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_SUBMISSION_FILE_BYTES = 15 * 1024 * 1024; // 15 MB

interface AllowedFormat {
  extensions: string[];
  mimeTypes: string[];
  fileType: StudyMaterial['fileType'];
  label: string;
}

export const ALLOWED_MATERIAL_FORMATS: AllowedFormat[] = [
  {
    extensions: ['.pdf'],
    mimeTypes: ['application/pdf'],
    fileType: 'pdf',
    label: 'PDF Document',
  },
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

export const MATERIAL_ACCEPT_ATTRIBUTE = ALLOWED_MATERIAL_FORMATS.flatMap(
  (f) => f.extensions
).join(',');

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

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function sanitizeStorageFileName(rawName: string): string {
  const trimmed = rawName.trim();
  const lastDot = trimmed.lastIndexOf('.');
  const base = lastDot > 0 ? trimmed.slice(0, lastDot) : trimmed;
  const ext = lastDot > 0 ? trimmed.slice(lastDot).toLowerCase().replace(/[^a-z0-9.]/g, '') : '';
  const safeBase = base
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
  return `${safeBase || 'material'}${ext.slice(0, 12)}`;
}

export function getFileExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  return idx >= 0 ? fileName.slice(idx).toLowerCase() : '';
}

export interface MaterialValidationResult {
  ok: boolean;
  error?: string;
  detectedType?: StudyMaterial['fileType'];
  contentType?: string;
}

export function validateMaterialFile(
  file: File,
  maxBytes = MAX_MATERIAL_FILE_BYTES
): MaterialValidationResult {
  if (!file) {
    return { ok: false, error: 'Please select a file to upload.' };
  }
  if (file.size <= 0) {
    return { ok: false, error: 'The selected file is empty (0 bytes).' };
  }
  if (file.size > maxBytes) {
    const limitMb = Math.round(maxBytes / (1024 * 1024));
    return {
      ok: false,
      error: `File size (${formatFileSize(file.size)}) exceeds the ${limitMb} MB limit.`,
    };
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
      error: `Unsupported file format "${ext || rawMime || 'unknown'}". Allowed formats: PDF, DOC, DOCX, PPT, PPTX, TXT, MD, RTF, XLS, XLSX, CSV, PNG, JPG, WEBP, GIF, MP4, WEBM, MOV, MP3, WAV, M4A, ZIP.`,
    };
  }

  const format = matchedByExt || matchedByMime!;
  // Reject obvious extension/MIME mismatches for executable safety
  if (matchedByExt && rawMime && rawMime !== 'application/octet-stream' && !matchedByExt.mimeTypes.includes(rawMime)) {
    // Allow minor browser quirks like text/plain for .md/.csv or x-zip-compressed for .zip
    const benignText = matchedByExt.fileType === 'txt' || ext === '.csv';
    if (!benignText) {
      return {
        ok: false,
        error: `File MIME type (${rawMime}) does not match extension (${ext}). Please re-export the file cleanly.`,
      };
    }
  }

  const contentType =
    (rawMime && rawMime !== 'application/octet-stream' && format.mimeTypes.includes(rawMime)
      ? rawMime
      : EXTENSION_MIME_FALLBACK[ext]) || format.mimeTypes[0];

  return {
    ok: true,
    detectedType: format.fileType,
    contentType,
  };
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

export interface StorageDiagnostic {
  code: string;
  httpStatus: number | null;
  serverMessage: string;
  userMessage: string;
  isStorageUnavailable: boolean;
}

function sanitizeDiagnosticText(text: string): string {
  return text
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[redacted-key]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]')
    .replace(/token=[^&\s"']+/gi, 'token=[redacted]')
    .slice(0, 260);
}

export function parseStorageError(err: unknown): StorageDiagnostic {
  const e = err as {
    code?: string;
    message?: string;
    status_?: number;
    customData?: { serverResponse?: string };
  };
  const code = e?.code || 'storage/unknown';
  let httpStatus: number | null = typeof e?.status_ === 'number' && e.status_ > 0 ? e.status_ : null;
  let serverMessage = '';

  const rawServer = e?.customData?.serverResponse;
  if (rawServer && typeof rawServer === 'string') {
    try {
      const parsed = JSON.parse(rawServer) as { error?: { code?: number; message?: string } };
      if (parsed?.error?.code && !httpStatus) httpStatus = parsed.error.code;
      if (parsed?.error?.message) serverMessage = sanitizeDiagnosticText(parsed.error.message);
    } catch {
      serverMessage = sanitizeDiagnosticText(rawServer);
    }
  }

  const lowerMsg = `${e?.message || ''} ${serverMessage}`.toLowerCase();

  if (code === 'storage/canceled') {
    return {
      code,
      httpStatus,
      serverMessage,
      userMessage: 'Upload was canceled before finishing.',
      isStorageUnavailable: false,
    };
  }

  if (code === 'storage/bucket-not-found' || (httpStatus === 404 && (code === 'storage/unknown' || lowerMsg.includes('not found')))) {
    return {
      code,
      httpStatus: httpStatus ?? 404,
      serverMessage: serverMessage || 'Bucket not found.',
      userMessage: `Firebase Storage bucket "${FIREBASE_STORAGE_BUCKET || 'configured bucket'}" is not provisioned or unavailable under the current pricing plan (HTTP 404). Publish using an HTTPS resource link instead, or upgrade to Blaze and initialize Storage in Firebase Console.`,
      isStorageUnavailable: true,
    };
  }

  if (code === 'storage/unauthorized' || httpStatus === 403) {
    return {
      code,
      httpStatus: httpStatus ?? 403,
      serverMessage,
      userMessage:
        'Permission denied by Firebase Storage Security Rules. Confirm your email is verified, you are signed in with an authorized Staff account, and the file meets format and 25 MB size limits.',
      isStorageUnavailable: false,
    };
  }

  if (code === 'storage/unauthenticated' || httpStatus === 401) {
    return {
      code,
      httpStatus: httpStatus ?? 401,
      serverMessage,
      userMessage: 'Your session expired or is unauthenticated. Please sign in again and retry.',
      isStorageUnavailable: false,
    };
  }

  if (code === 'storage/quota-exceeded' || httpStatus === 402 || lowerMsg.includes('billing')) {
    return {
      code,
      httpStatus,
      serverMessage,
      userMessage:
        'Firebase Storage quota exceeded or unavailable on the current plan. Use an HTTPS resource link instead, or ask your administrator to review the Firebase billing plan.',
      isStorageUnavailable: true,
    };
  }

  if (code === 'storage/retry-limit-exceeded' || lowerMsg.includes('network') || lowerMsg.includes('failed to fetch')) {
    return {
      code,
      httpStatus,
      serverMessage,
      userMessage: 'Network error while uploading. Check your internet connection and try again.',
      isStorageUnavailable: false,
    };
  }

  if (code === 'storage/invalid-argument' || code === 'storage/invalid-checksum') {
    return {
      code,
      httpStatus,
      serverMessage,
      userMessage: 'The file could not be accepted or became corrupted during transfer. Please re-select the file and try again.',
      isStorageUnavailable: false,
    };
  }

  if (code === 'storage/project-not-found') {
    return {
      code,
      httpStatus,
      serverMessage,
      userMessage: 'Configured Firebase project was not found. Verify your Vercel VITE_FIREBASE_* environment variables match the active Firebase project.',
      isStorageUnavailable: true,
    };
  }

  return {
    code,
    httpStatus,
    serverMessage,
    userMessage: `File upload failed (${code}${httpStatus ? `, HTTP ${httpStatus}` : ''})${serverMessage ? `: ${serverMessage}` : ''}. You can publish an HTTPS resource link instead.`,
    isStorageUnavailable: false,
  };
}

export interface StorageProbeResult {
  available: boolean;
  httpStatus: number | null;
  bucket: string;
  reason?: string;
}

export async function probeStorageAvailability(): Promise<StorageProbeResult> {
  const bucket = FIREBASE_STORAGE_BUCKET;
  if (!bucket) {
    return {
      available: false,
      httpStatus: null,
      bucket: '',
      reason: 'No Firebase Storage bucket is configured (VITE_FIREBASE_STORAGE_BUCKET / firebase-applet-config.json).',
    };
  }
  try {
    const res = await fetch(
      `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(bucket)}/o?maxResults=1`,
      { method: 'GET', cache: 'no-store' }
    );
    if (res.status === 404) {
      return {
        available: false,
        httpStatus: 404,
        bucket,
        reason: `Bucket "${bucket}" returned HTTP 404 (not provisioned). Firebase Storage requires the Blaze plan to initialize a default bucket.`,
      };
    }
    // 200, 401, or 403 all mean the bucket endpoint exists (403 is expected when unauthenticated rules protect listing)
    if (res.ok || res.status === 401 || res.status === 403) {
      return { available: true, httpStatus: res.status, bucket };
    }
    return {
      available: false,
      httpStatus: res.status,
      bucket,
      reason: `Storage endpoint responded with HTTP ${res.status}.`,
    };
  } catch {
    // Network/offline probe error — do not claim bucket is missing
    return { available: true, httpStatus: null, bucket };
  }
}

export interface ResumableUploadHandle {
  task: UploadTask;
  promise: Promise<{ downloadUrl: string; storagePath: string; fileName: string; contentType: string; sizeBytes: number }>;
}

export function startMaterialUploadResumable(params: {
  file: File;
  uid: string;
  subjectId: string;
  contentType: string;
  onProgress?: (pct: number, bytesTransferred: number, totalBytes: number) => void;
}): ResumableUploadHandle {
  const { file, uid, subjectId, contentType, onProgress } = params;
  const safeName = sanitizeStorageFileName(file.name);
  const storagePath = `materials/${uid}/${Date.now()}_${safeName}`;
  const ref = storageRef(storage, storagePath);

  const task = uploadBytesResumable(ref, file, {
    contentType,
    customMetadata: {
      uploadedBy: uid,
      subjectId,
      originalName: file.name.slice(0, 120),
    },
  });

  const promise = new Promise<{
    downloadUrl: string;
    storagePath: string;
    fileName: string;
    contentType: string;
    sizeBytes: number;
  }>((resolve, reject) => {
    task.on(
      'state_changed',
      (snapshot) => {
        const pct = snapshot.totalBytes
          ? Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100)
          : 0;
        onProgress?.(pct, snapshot.bytesTransferred, snapshot.totalBytes);
      },
      (err) => reject(err),
      async () => {
        try {
          const downloadUrl = await getDownloadURL(task.snapshot.ref);
          resolve({
            downloadUrl,
            storagePath,
            fileName: file.name.slice(0, 200),
            contentType,
            sizeBytes: file.size,
          });
        } catch (err) {
          reject(err);
        }
      }
    );
  });

  return { task, promise };
}

export async function deleteMaterialStorageObject(storagePath?: string): Promise<void> {
  if (!storagePath || !storagePath.startsWith('materials/')) return;
  try {
    await deleteObject(storageRef(storage, storagePath));
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'storage/object-not-found' || code === 'storage/bucket-not-found') {
      return;
    }
    throw err;
  }
}

export function buildDownloadUrl(url: string): string {
  if (!url) return '#';
  const trimmed = url.trim();
  if (!trimmed.startsWith('https://')) return '#';
  return trimmed;
}
