import { describe, it, expect } from 'vitest';
import lock from '../../package-lock.json';
import { chunkFileNames, manualChunks } from '../../vite.chunks.js';

// PERF-P1: "vendor" loads on every page, so nothing only the PDF needs may be in it.

const chunkOf = (name) => manualChunks(`/app/node_modules/${name}/dist/index.js`);

/** Every package jsPDF brings along, from the lock file. */
function withDependencies(name, seen = new Set()) {
  if (seen.has(name)) return seen;
  seen.add(name);
  const pkg = lock.packages[`node_modules/${name}`] ?? {};
  Object.keys({ ...pkg.dependencies, ...pkg.optionalDependencies }).forEach((n) => withDependencies(n, seen));
  return seen;
}

describe('where packages go in the build', () => {
  it('no package of the PDF library is in a chunk that pages load', () => {
    const packages = [...withDependencies('jspdf'), 'jspdf-autotable'].filter((n) => !n.startsWith('@types/'));
    expect(packages.length).toBeGreaterThan(10);
    expect(packages.filter((n) => chunkOf(n) !== undefined)).toEqual([]);
  });

  it('the app\'s own packages keep their place', () => {
    expect(chunkOf('react-dom')).toBe('react');
    expect(chunkOf('scheduler')).toBe('react');
    expect(chunkOf('axios')).toBe('vendor');
    expect(chunkOf('i18next')).toBe('vendor');
  });

  it('marks the parts of jsPDF the app never uses, so they are not saved for offline', () => {
    expect(chunkFileNames({ facadeModuleId: '/app/node_modules/html2canvas/dist/html2canvas.esm.js' })).toMatch(/pdf-unused-/);
    expect(chunkFileNames({ facadeModuleId: '/app/src/pages/reports/reportPdf.js' })).toBe('assets/[name]-[hash].js');
  });
});
