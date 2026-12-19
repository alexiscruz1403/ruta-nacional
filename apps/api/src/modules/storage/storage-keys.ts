import { randomUUID } from 'node:crypto';

/** Allowed upload types and size (SPEC §6.5). */
export const ALLOWED_CONTENT_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
} as const;

export type AllowedContentType = keyof typeof ALLOWED_CONTENT_TYPES;

/**
 * Types the API itself may store (report CSVs). Kept apart from the upload list so the
 * browser can never upload them.
 */
export const GENERATED_CONTENT_TYPES = { ...ALLOWED_CONTENT_TYPES, 'text/csv': 'csv' } as const;

export type GeneratedContentType = keyof typeof GENERATED_CONTENT_TYPES;

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export function isAllowedContentType(value: string): value is AllowedContentType {
  return Object.hasOwn(ALLOWED_CONTENT_TYPES, value);
}

/** Top level areas under the project prefix: `public/` is served by the CDN, `private/` only by presigned GET. */
export type StorageArea = 'public' | 'private';

const SEGMENT = /^[a-z0-9][a-z0-9-]*$/;

/**
 * Builds a server generated object key: `{prefix}{area}/{...folders}/{uuid}.{ext}`.
 * The original file name is never used.
 */
export function buildKey(
  prefix: string,
  area: StorageArea,
  folders: string[],
  contentType: GeneratedContentType,
): string {
  for (const folder of folders) {
    if (!SEGMENT.test(folder)) throw new Error(`Invalid key segment: "${folder}"`);
  }
  const path = [area, ...folders, `${randomUUID()}.${GENERATED_CONTENT_TYPES[contentType]}`];
  return `${prefix}${path.join('/')}`;
}

const SAFE_KEY = /^[a-z0-9][a-z0-9/._-]*$/i;

/**
 * True only for keys inside the project prefix. R2 tokens cannot be limited by prefix,
 * so this check is what keeps each project in its own folder of the shared bucket.
 */
export function isOwnKey(prefix: string, key: string): boolean {
  if (!key.startsWith(prefix) || key.length === prefix.length) return false;
  if (!SAFE_KEY.test(key)) return false;
  return key.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..');
}
