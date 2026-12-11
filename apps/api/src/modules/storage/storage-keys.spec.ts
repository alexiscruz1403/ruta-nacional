import { describe, expect, it } from 'vitest';
import { MAX_UPLOAD_BYTES, buildKey, isAllowedContentType, isOwnKey } from './storage-keys';

const PREFIX = 'boleteria/';
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

describe('buildKey', () => {
  it('builds a key under the prefix with a generated name', () => {
    const key = buildKey(PREFIX, 'public', ['vehicles'], 'image/webp');
    expect(key).toMatch(new RegExp(`^boleteria/public/vehicles/${UUID}\\.webp$`));
  });

  it('supports nested prefixes and folders', () => {
    const key = buildKey('dev/boleteria/', 'private', ['incidents', 'abc-123'], 'application/pdf');
    expect(key).toMatch(new RegExp(`^dev/boleteria/private/incidents/abc-123/${UUID}\\.pdf$`));
  });

  it('rejects unsafe folder names', () => {
    expect(() => buildKey(PREFIX, 'public', ['..'], 'image/png')).toThrow();
    expect(() => buildKey(PREFIX, 'public', ['a/b'], 'image/png')).toThrow();
    expect(() => buildKey(PREFIX, 'public', [''], 'image/png')).toThrow();
  });
});

describe('isOwnKey', () => {
  it('accepts keys generated for the project', () => {
    expect(isOwnKey(PREFIX, buildKey(PREFIX, 'private', ['tickets'], 'application/pdf'))).toBe(
      true,
    );
  });

  it('rejects keys outside the prefix or with traversal', () => {
    expect(isOwnKey(PREFIX, 'gastronomico/public/logo.webp')).toBe(false);
    expect(isOwnKey(PREFIX, 'boleteria/../gastronomico/x.webp')).toBe(false);
    expect(isOwnKey(PREFIX, 'boleteria//x.webp')).toBe(false);
    expect(isOwnKey(PREFIX, 'boleteria/')).toBe(false);
    expect(isOwnKey(PREFIX, 'boleteria/public/a b.webp')).toBe(false);
  });
});

describe('upload limits', () => {
  it('only allows the whitelisted MIME types', () => {
    expect(isAllowedContentType('image/webp')).toBe(true);
    expect(isAllowedContentType('application/pdf')).toBe(true);
    expect(isAllowedContentType('image/svg+xml')).toBe(false);
    expect(isAllowedContentType('toString')).toBe(false);
  });

  it('caps uploads at 5 MB', () => {
    expect(MAX_UPLOAD_BYTES).toBe(5_242_880);
  });
});
