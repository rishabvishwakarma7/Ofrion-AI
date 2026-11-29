import type {
  OfferIntegrityStatus,
  OfferLifecycleStatus,
  PortalRole,
} from '../types/offertrust';

export const MAX_OFFER_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

export const ALLOWED_OFFER_MIME_TYPES = new Set([
  'application/pdf',
  'text/plain',
  'image/png',
  'image/jpeg',
]);

export const ALLOWED_OFFER_EXTENSIONS = new Set(['.pdf', '.txt', '.png', '.jpg', '.jpeg']);

export const OFFER_LIFECYCLE_STATUSES: OfferLifecycleStatus[] = [
  'Offered',
  'Accepted',
  'Declined',
  'Withdrawn',
  'Joined',
];

export const OFFER_INTEGRITY_STATUSES: OfferIntegrityStatus[] = [
  'Pending verification',
  'AI-screened',
  'Awaiting issuer',
  'Issuer-confirmed',
  'Record-matched',
  'Manual review',
  'Rejected after investigation',
  'Superseded',
  'Expired',
];

export type VerificationDisplayStatus =
  | 'Verified'
  | 'Pending Verification'
  | 'Rejected'
  | 'Expired';

export function toVerificationDisplayStatus(
  status: OfferIntegrityStatus,
  validUntil?: string,
  now: Date = new Date()
): VerificationDisplayStatus {
  if (status === 'Expired' || (validUntil && isOfferExpired(validUntil, now))) {
    return 'Expired';
  }
  if (status === 'Rejected after investigation') {
    return 'Rejected';
  }
  if (status === 'Record-matched' || status === 'Issuer-confirmed') {
    return 'Verified';
  }
  return 'Pending Verification';
}

export function isOfferExpired(validUntil?: string, now: Date = new Date()): boolean {
  if (!validUntil) return false;
  const trimmed = validUntil.trim();
  if (!trimmed) return false;
  // Treat YYYY-MM-DD as valid through end of that UTC day
  const isoTarget = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
    ? `${trimmed}T23:59:59.999Z`
    : trimmed;
  const parsed = Date.parse(isoTarget);
  if (Number.isNaN(parsed)) return false;
  return parsed < now.getTime();
}

export function sanitizeUploadFileName(rawName: string | undefined): string {
  const base = String(rawName || 'offer-document.txt')
    .replace(/\\/g, '/')
    .split('/')
    .pop() || 'offer-document.txt';
  const cleaned = base
    .replace(/\.\.+/g, '.')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/^[._-]+/, '');
  return (cleaned || 'offer-document.txt').slice(0, 120);
}

export function getFileExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  return idx >= 0 ? fileName.slice(idx).toLowerCase() : '';
}

export interface OfferUploadValidationInput {
  fileName?: string;
  textContent?: string;
  pdfBase64?: string;
  mimeType?: string;
}

export type OfferUploadValidationResult =
  | {
      ok: true;
      sanitizedFileName: string;
      resolvedMimeType: string;
      rawBytesOrText: string | Buffer;
      byteLength: number;
    }
  | {
      ok: false;
      statusCode: number;
      error: string;
    };

export function validateOfferUploadPayload(
  input: OfferUploadValidationInput
): OfferUploadValidationResult {
  const rawText = typeof input.textContent === 'string' ? input.textContent.trim() : '';
  const rawBase64 = typeof input.pdfBase64 === 'string' ? input.pdfBase64.trim() : '';

  if (!rawText && !rawBase64) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Provide offer text or upload a PDF, TXT, PNG, or JPG offer document.',
    };
  }

  const sanitizedFileName = sanitizeUploadFileName(
    input.fileName || (rawBase64 ? 'submitted-offer.pdf' : 'submitted-offer.txt')
  );
  const ext = getFileExtension(sanitizedFileName);

  if (ext && !ALLOWED_OFFER_EXTENSIONS.has(ext)) {
    return {
      ok: false,
      statusCode: 400,
      error: `Unsupported file extension "${ext}". Allowed formats: .pdf, .txt, .png, .jpg, .jpeg.`,
    };
  }

  const requestedMime = String(input.mimeType || (rawBase64 ? 'application/pdf' : 'text/plain'))
    .trim()
    .toLowerCase();

  if (!ALLOWED_OFFER_MIME_TYPES.has(requestedMime)) {
    return {
      ok: false,
      statusCode: 400,
      error: `Unsupported file MIME type "${requestedMime}". Allowed types: PDF, plain text, PNG, JPEG.`,
    };
  }

  if (rawBase64) {
    // Strip optional data URL prefix if supplied cleanly, reject malformed base64
    const normalizedBase64 = rawBase64.replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(normalizedBase64) || normalizedBase64.length % 4 !== 0) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Uploaded file payload is not valid base64.',
      };
    }

    const decoded = Buffer.from(normalizedBase64, 'base64');
    if (decoded.byteLength === 0) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Uploaded file is empty.',
      };
    }
    if (decoded.byteLength > MAX_OFFER_UPLOAD_BYTES) {
      return {
        ok: false,
        statusCode: 413,
        error: 'Uploaded offer document exceeds the 5 MB maximum size limit.',
      };
    }
    if (requestedMime === 'application/pdf' && !decoded.subarray(0, 5).toString('ascii').startsWith('%PDF-')) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Uploaded PDF does not have a valid %PDF header signature.',
      };
    }

    return {
      ok: true,
      sanitizedFileName,
      resolvedMimeType: requestedMime,
      rawBytesOrText: decoded,
      byteLength: decoded.byteLength,
    };
  }

  const byteLength = Buffer.byteLength(rawText, 'utf8');
  if (byteLength > MAX_OFFER_UPLOAD_BYTES) {
    return {
      ok: false,
      statusCode: 413,
      error: 'Submitted offer text exceeds the 5 MB maximum size limit.',
    };
  }

  return {
    ok: true,
    sanitizedFileName,
    resolvedMimeType: requestedMime,
    rawBytesOrText: rawText,
    byteLength,
  };
}

export function canTransitionOfferLifecycle(
  currentStatus: OfferLifecycleStatus,
  targetStatus: OfferLifecycleStatus,
  actorRole: PortalRole,
  validUntil?: string,
  now: Date = new Date()
): { allowed: true } | { allowed: false; statusCode: number; reason: string } {
  if (!OFFER_LIFECYCLE_STATUSES.includes(targetStatus)) {
    return {
      allowed: false,
      statusCode: 400,
      reason: `Invalid offer status "${targetStatus}".`,
    };
  }

  if (currentStatus === targetStatus) {
    return {
      allowed: false,
      statusCode: 409,
      reason: `Offer is already marked as ${currentStatus}.`,
    };
  }

  if (currentStatus === 'Withdrawn' || currentStatus === 'Declined' || currentStatus === 'Joined') {
    return {
      allowed: false,
      statusCode: 409,
      reason: `Offer is in terminal status "${currentStatus}" and cannot transition to "${targetStatus}".`,
    };
  }

  if (actorRole === 'candidate') {
    if (!['Accepted', 'Declined', 'Joined'].includes(targetStatus)) {
      return {
        allowed: false,
        statusCode: 403,
        reason: 'Candidates can only Accept, Decline, or Mark Joined on their own offers.',
      };
    }
    if (targetStatus === 'Accepted' && isOfferExpired(validUntil, now)) {
      return {
        allowed: false,
        statusCode: 409,
        reason: `This offer expired on ${validUntil} and can no longer be accepted.`,
      };
    }
    if ((targetStatus === 'Accepted' || targetStatus === 'Declined') && currentStatus !== 'Offered') {
      return {
        allowed: false,
        statusCode: 409,
        reason: `Cannot transition offer from "${currentStatus}" to "${targetStatus}".`,
      };
    }
    if (targetStatus === 'Joined' && currentStatus !== 'Accepted') {
      return {
        allowed: false,
        statusCode: 409,
        reason: 'Offer must be Accepted before marking Joined.',
      };
    }
    return { allowed: true };
  }

  if (actorRole === 'hr' || actorRole === 'company_admin') {
    if (targetStatus !== 'Withdrawn' && targetStatus !== 'Joined') {
      return {
        allowed: false,
        statusCode: 403,
        reason: 'HR can only Withdraw an offer or confirm Joined status.',
      };
    }
    if (targetStatus === 'Joined' && currentStatus !== 'Accepted') {
      return {
        allowed: false,
        statusCode: 409,
        reason: 'Offer must be Accepted by candidate before confirming Joined.',
      };
    }
    return { allowed: true };
  }

  return {
    allowed: false,
    statusCode: 403,
    reason: 'Role not authorized to transition offer lifecycle.',
  };
}

export function isValidEnumValue<T extends string>(
  value: unknown,
  allowed: readonly T[]
): value is T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value);
}
