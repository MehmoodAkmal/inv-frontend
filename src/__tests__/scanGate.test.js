import { describe, it, expect } from 'vitest';
import { createScanGate } from '../components/camera-scan/scanGate';
import { codeVariants, findByCameraCode } from '../components/camera-scan/cameraCodes';

describe('scan gate', () => {
  it('counts after two agreeing reads, once while the code stays in view', () => {
    const gate = createScanGate();
    expect(gate.see('111', 0)).toBe(false);
    expect(gate.see('111', 150)).toBe(true);
    for (let t = 300; t < 10000; t += 150) expect(gate.see('111', t)).toBe(false);
  });

  it('counts again only after about 1.5 s out of view', () => {
    const gate = createScanGate();
    gate.see('111', 0);
    gate.see('111', 100);
    expect(gate.see('111', 1500)).toBe(false); // out of view for 1.4 s
    expect(gate.see('111', 3000)).toBe(false); // first read after 1.5 s away
    expect(gate.see('111', 3100)).toBe(true);
  });

  it('does not count one misread, and follows each code on its own', () => {
    const gate = createScanGate();
    expect(gate.see('999', 0)).toBe(false);
    expect(gate.see('111', 100)).toBe(false);
    expect(gate.see('222', 100)).toBe(false);
    expect(gate.see('111', 200)).toBe(true);
    expect(gate.see('222', 200)).toBe(true);
    expect(gate.see('999', 5000)).toBe(false);
  });

  it('keeps a counted code from counting again after a pause', () => {
    const gate = createScanGate();
    gate.see('111', 0);
    gate.see('111', 100);
    gate.hold(60000);
    expect(gate.see('111', 60100)).toBe(false);
    expect(gate.see('111', 60200)).toBe(false);
  });
});

describe('camera codes', () => {
  const items = [
    { id: 'upc', barcode: '012345678905' },
    { id: 'short', barcode: '12345678905' },
  ];

  it('tries a 13-digit code starting with 0 as a 12-digit one too', () => {
    expect(codeVariants('0012345678905')).toEqual(['0012345678905', '012345678905']);
    expect(codeVariants('4012345678905')).toEqual(['4012345678905']);
    expect(codeVariants('000123')).toEqual(['000123']);
    expect(findByCameraCode(items, '0012345678905').id).toBe('upc');
    expect(findByCameraCode(items, '012345678905').id).toBe('upc');
    expect(findByCameraCode(items, '999')).toBeNull();
  });

  it('prefers the code exactly as read', () => {
    const both = [...items, { id: 'ean', barcode: '0012345678905' }];
    expect(findByCameraCode(both, '0012345678905').id).toBe('ean');
  });
});
