import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { INSTALL_APPS, installAppFor } from './install-apps';

describe('installAppFor', () => {
  it('gives each role its app', () => {
    expect(installAppFor('ADMIN')).toBe('admin');
    expect(installAppFor('OPERATOR')).toBe('operator');
    expect(installAppFor('SELLER')).toBe('seller');
    expect(installAppFor('DRIVER')).toBe('driver');
    expect(installAppFor('CUSTOMER')).toBe('public');
  });

  it('falls back to the public app without a known role', () => {
    expect(installAppFor(undefined)).toBe('public');
    expect(installAppFor('toString')).toBe('public');
  });
});

describe('manifests', () => {
  const manifests = Object.values(INSTALL_APPS).map((app) => ({
    app,
    json: JSON.parse(readFileSync(`public${app.manifest}`, 'utf8')) as {
      id: string;
      start_url: string;
      scope: string;
      short_name: string;
    },
  }));

  it('have different ids, so the browser keeps them as separate apps', () => {
    expect(new Set(manifests.map((m) => m.json.id)).size).toBe(manifests.length);
  });

  it('match the catalog and start inside their scope', () => {
    for (const { app, json } of manifests) {
      expect(json.start_url).toBe(app.start);
      expect(json.short_name).toBe(app.title);
      expect(json.start_url.startsWith(json.scope)).toBe(true);
    }
  });
});
