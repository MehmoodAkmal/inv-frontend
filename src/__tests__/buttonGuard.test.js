import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(process.cwd(), 'src');
const files = readdirSync(root, { recursive: true })
  .map(String)
  .filter((f) => /\.(jsx?|css)$/.test(f) && !f.includes('__tests__'));

describe('one button style', () => {
  it('no file uses the old .btn-* classes', () => {
    const bad = files.filter((f) => /\bbtn-(primary|secondary|danger)\b/.test(readFileSync(join(root, f), 'utf8')));
    expect(bad).toEqual([]);
  });
});
