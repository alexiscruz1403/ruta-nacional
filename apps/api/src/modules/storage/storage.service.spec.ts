import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { type ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import { type Env } from '../../config/env';
import { StorageService } from './storage.service';

function service(overrides: Partial<Env> = {}): StorageService {
  const values: Partial<Env> = {
    R2_PREFIX: 'boleteria/',
    R2_ACCOUNT_ID: 'account',
    R2_ACCESS_KEY_ID: 'key',
    R2_SECRET_ACCESS_KEY: 'secret',
    R2_BUCKET: 'bucket',
    R2_PUBLIC_URL: 'https://files.example.test/',
    ...overrides,
  };
  const config = { get: (k: keyof Env) => values[k] } as unknown as ConfigService<Env, true>;
  return new StorageService(config);
}

describe('StorageService', () => {
  it('answers 503 when R2 is not configured', async () => {
    const s = service({ R2_BUCKET: undefined });
    expect(s.isConfigured).toBe(false);
    await expect(s.presignUpload('public', ['vehicles'], 'image/webp', 100)).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  it('presigns uploads under the project prefix (no network call)', async () => {
    const { key, uploadUrl } = await service().presignUpload(
      'public',
      ['vehicles'],
      'image/webp',
      1000,
    );
    expect(key.startsWith('boleteria/public/vehicles/')).toBe(true);
    const url = new URL(uploadUrl);
    expect(url.hostname.endsWith('account.r2.cloudflarestorage.com')).toBe(true);
    expect(url.pathname).toContain('/boleteria/public/vehicles/');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('300');
    expect(url.searchParams.has('x-amz-checksum-crc32')).toBe(false);
  });

  it('rejects disallowed types and oversized files', async () => {
    const s = service();
    await expect(s.presignUpload('public', ['x'], 'image/gif', 10)).rejects.toThrow(
      BadRequestException,
    );
    await expect(s.presignUpload('public', ['x'], 'image/png', 6 * 1024 * 1024)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('refuses keys from other projects', async () => {
    await expect(service().presignDownload('gastronomico/private/x.pdf')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('builds public URLs only for public objects', () => {
    const s = service();
    expect(s.publicUrl('boleteria/public/company/logo.webp')).toBe(
      'https://files.example.test/boleteria/public/company/logo.webp',
    );
    expect(() => s.publicUrl('boleteria/private/tickets/a.pdf')).toThrow(BadRequestException);
  });
});
