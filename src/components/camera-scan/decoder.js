/** The barcode kinds found on shop packets. */
export const BARCODE_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39'];

let cached = null;

/** The browser's own reader, only if it knows every format we need. */
async function nativeDetector() {
  const Native = globalThis.BarcodeDetector;
  if (!Native?.getSupportedFormats) return null;
  try {
    const supported = await Native.getSupportedFormats();
    if (!BARCODE_FORMATS.every((f) => supported.includes(f))) return null;
    return new Native({ formats: BARCODE_FORMATS });
  } catch {
    return null;
  }
}

async function create() {
  const native = await nativeDetector();
  if (native) return native;
  // Downloaded only when needed: it is large (see manualChunks in vite.config.js)
  const { createZxingDetector } = await import('./zxingDecoder');
  return createZxingDetector(BARCODE_FORMATS);
}

/** Resolves to an object with `detect(video)`. A failure is not remembered, so "Retry" tries again. */
export function loadDecoder() {
  if (!cached) {
    cached = create().catch((error) => {
      cached = null;
      throw error;
    });
  }
  return cached;
}
