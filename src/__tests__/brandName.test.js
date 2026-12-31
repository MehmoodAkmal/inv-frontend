import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import manifest from '../../pwa.manifest.js';

const root = resolve(__dirname, '../..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');

const OLD_NAME = /dukaan\s*plus|دکان\s*پلس/i;

/** Every .js/.jsx file under a folder, tests left out. */
const sourceFiles = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sourceFiles(path);
    return /\.jsx?$/.test(entry.name) ? [relative(root, path)] : [];
  });

describe('brand name', () => {
  it('has no trace of the old name', () => {
    const svgs = readdirSync(resolve(root, 'public')).filter((f) => f.endsWith('.svg')).map((f) => `public/${f}`);
    const sources = sourceFiles(resolve(root, 'src'));
    expect(svgs.length).toBeGreaterThan(0);
    expect(sources.length).toBeGreaterThan(100);
    const files = ['src/i18n/en.json', 'src/i18n/ur.json', 'index.html', 'pwa.manifest.js', ...svgs, ...sources];
    expect(files.filter((f) => OLD_NAME.test(read(f)))).toEqual([]);
  });

  it('installs under the new name, the same on iPhone', () => {
    expect(manifest.name).toBe('Smart Counter POS');
    expect(manifest.short_name).toBe('Smart Counter');
    const apple = read('index.html').match(/name="apple-mobile-web-app-title" content="([^"]*)"/)?.[1];
    expect(apple).toBe(manifest.short_name);
  });

  it('is written in Urdu letters in Urdu', () => {
    expect(read('src/i18n/ur.json')).not.toMatch(/smart\s*counter/i);
    expect(JSON.parse(read('src/i18n/ur.json')).app.name).toBe('سمارٹ کاؤنٹر');
  });

  // Chrome never fetches a known icon URL again, so a new picture needs a new name.
  it('uses new icon file names that exist', () => {
    expect(manifest.icons.length).toBeGreaterThan(0);
    manifest.icons.forEach(({ src }) => {
      expect(src).toMatch(/-v2\.(png|svg)$/);
      expect(existsSync(resolve(root, `public${src}`)), src).toBe(true);
    });
  });
});
