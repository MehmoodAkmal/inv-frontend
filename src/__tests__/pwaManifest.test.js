import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import manifest from '../../pwa.manifest.js';

const root = resolve(__dirname, '../..');

describe('web app manifest', () => {
  it('keeps earlier installs as the same app and starts at /app', () => {
    expect(manifest.id).toBe('/pos');
    expect(manifest.start_url).toBe('/app');
    expect(manifest.scope).toBe('/');
  });

  it('only brings an open app forward when a link is clicked', () => {
    expect(manifest.launch_handler.client_mode).toEqual(['focus-existing', 'auto']);
    expect(manifest.shortcuts).toBeUndefined();
  });

  it('points at files that exist, with wide and narrow screenshots', () => {
    [...manifest.icons, ...manifest.screenshots].forEach(({ src }) => {
      expect(() => readFileSync(resolve(root, `public${src}`)), src).not.toThrow();
    });
    expect(manifest.screenshots.map((s) => s.form_factor)).toEqual(['wide', 'wide', 'narrow']);
  });

  it('never lets a new version take over by itself', () => {
    const config = readFileSync(resolve(root, 'vite.config.js'), 'utf8');
    expect(config).toContain('registerType: "prompt"');
    expect(config).not.toMatch(/skipWaiting:\s*true|clientsClaim:\s*true/);
  });
});
