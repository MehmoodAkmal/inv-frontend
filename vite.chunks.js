// Which file each package lands in (used by vite.config.js). A bad split gives a
// blank page to everybody: after a change, open the built app, not only the tests.

// The PDF library, and packages only it needs. They must stay out of "vendor",
// which every page loads: a report asks for them when somebody clicks "PDF".
const PDF_ONLY =
  /[\\/]node_modules[\\/](jspdf|jspdf-autotable|fflate|fast-png|iobuffer|pako|html2canvas|css-line-break|text-segmentation|utrie|base64-arraybuffer|dompurify|canvg|core-js|raf|performance-now|rgbcolor|stackblur-canvas|svg-pathdata|regenerator-runtime|@babel[\\/]runtime)[\\/]/;
// Loaded by jsPDF only to print web pages or SVG pictures, which the app never does.
const PDF_NEVER_USED = /[\\/]node_modules[\\/](html2canvas|dompurify|canvg)[\\/]/;

export function manualChunks(id) {
  if (id.includes("node_modules")) {
    // Its own chunk, loaded only when the camera needs it (not in "vendor")
    if (/[\\/]node_modules[\\/](barcode-detector|zxing-wasm)[\\/]/.test(id)) return "barcode";
    // No name on purpose: Rollup then keeps them with reportPdf.js, the only
    // file that imports them, so no page can pull them in.
    if (PDF_ONLY.test(id)) return undefined;
    if (id.includes("recharts")) return "recharts";
    if (id.includes("react-router")) return "router";
    if (id.includes("@tanstack")) return "query";
    // react, react-dom and scheduler must share one chunk: split apart,
    // react-dom can run before scheduler's chunk has initialised and
    // the app crashes on load ("setting 'unstable_now'").
    if (/[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) return "react";
    return "vendor";
  }
}

export const chunkFileNames = (chunk) =>
  PDF_NEVER_USED.test(chunk.facadeModuleId ?? "") ? "assets/pdf-unused-[name]-[hash].js" : "assets/[name]-[hash].js";
