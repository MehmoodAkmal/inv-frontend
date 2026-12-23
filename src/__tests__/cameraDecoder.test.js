import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const zxing = vi.hoisted(() => ({ prepare: vi.fn(() => Promise.resolve()), purge: vi.fn() }));
vi.mock('barcode-detector/ponyfill', () => ({
  prepareZXingModule: zxing.prepare,
  purgeZXingModule: zxing.purge,
  BarcodeDetector: class {
    constructor(options) {
      this.options = options;
      this.library = true;
    }
  },
}));

const load = async () => {
  vi.resetModules();
  return (await import('../components/camera-scan/decoder')).loadDecoder;
};
const native = (formats) =>
  class {
    static getSupportedFormats = async () => formats;
  };
const ALL = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code'];

beforeEach(() => vi.clearAllMocks());
afterEach(() => delete globalThis.BarcodeDetector);

describe('barcode decoder', () => {
  it('uses the browser reader when it knows every format', async () => {
    globalThis.BarcodeDetector = native(ALL);
    const loadDecoder = await load();
    expect((await loadDecoder()).library).toBeUndefined();
    expect(zxing.prepare).not.toHaveBeenCalled();
  });

  it('loads the library otherwise, with the .wasm from our own build', async () => {
    globalThis.BarcodeDetector = native(['qr_code', 'ean_13']);
    const loadDecoder = await load();
    expect((await loadDecoder()).library).toBe(true);
    const { locateFile } = zxing.prepare.mock.calls[0][0].overrides;
    const url = locateFile('zxing_reader.wasm', 'https://cdn.example/');
    expect(url).toMatch(/zxing_reader.*\.wasm/);
    expect(url).not.toMatch(/jsdelivr|cdn\.example/);
  });

  it('does not remember a failed load', async () => {
    zxing.prepare.mockRejectedValueOnce(new Error('offline'));
    const loadDecoder = await load();
    await expect(loadDecoder()).rejects.toThrow('offline');
    expect(zxing.purge).toHaveBeenCalled();
    expect((await loadDecoder()).library).toBe(true);
    expect(await loadDecoder()).toBe(await loadDecoder());
  });
});
