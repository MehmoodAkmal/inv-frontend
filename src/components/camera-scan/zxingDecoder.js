import { BarcodeDetector, prepareZXingModule, purgeZXingModule } from 'barcode-detector/ponyfill';
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';

/**
 * The reader for browsers without their own (iPhone, Firefox, most computers).
 * Its .wasm file comes from our own build: by default the library would fetch
 * it from a public CDN, which fails offline.
 */
export async function createZxingDetector(formats) {
  try {
    await prepareZXingModule({
      overrides: { locateFile: (path, prefix) => (path.endsWith('.wasm') ? wasmUrl : prefix + path) },
      fireImmediately: true,
    });
  } catch (error) {
    purgeZXingModule(); // the library remembers a failed load
    throw error;
  }
  return new BarcodeDetector({ formats });
}
