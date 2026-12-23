import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

// Installable app shell that also opens offline (the Counter keeps its own
// data in IndexedDB). The service worker is registered only in production
// builds (src/main.jsx); API answers are never cached by it.
const pwa = VitePWA({
  strategies: "generateSW",
  registerType: "autoUpdate",
  injectRegister: false,
  includeAssets: ["favicon.svg", "logo.svg", "apple-touch-icon.png"],
  manifest: {
    name: "Dukaan Plus",
    short_name: "Dukaan Plus",
    description: "Every branch, one place: counter, stock and sales for your shops",
    start_url: "/pos",
    scope: "/",
    display: "standalone",
    orientation: "any",
    // --primary / --surface from src/design-system/tokens.css
    theme_color: "#4F46E5",
    background_color: "#F8FAFC",
    // Generated from public/app-icon*.svg (logo B+, see design-system/Logo.jsx)
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/app-icon-rounded.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
  },
  workbox: {
    // wasm: the camera scanner's reader, so it also works offline
    globPatterns: ["**/*.{js,css,html,svg,png,ico,woff2,wasm}"],
    maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
    navigateFallback: "/index.html",
    navigateFallbackDenylist: [/^\/api\//],
    cleanupOutdatedCaches: true,
    // Only the web fonts are cached at run time; /api requests always go to the network.
    runtimeCaching: [
      {
        urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/i,
        handler: "CacheFirst",
        options: {
          cacheName: "google-fonts",
          expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 },
          cacheableResponse: { statuses: [0, 200] },
        },
      },
    ],
  },
  devOptions: { enabled: false },
});

export default defineConfig({
  plugins: [react(), pwa],
  optimizeDeps: {
    include: ["recharts"],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules")) {
            // Its own chunk, loaded only when the camera needs it (not in "vendor")
            if (/[\\/]node_modules[\\/](barcode-detector|zxing-wasm)[\\/]/.test(id)) return "barcode";
            if (id.includes("recharts")) return "recharts";
            if (id.includes("react-router")) return "router";
            if (id.includes("@tanstack")) return "query";
            // react, react-dom and scheduler must share one chunk: split apart,
            // react-dom can run before scheduler's chunk has initialised and
            // the app crashes on load ("setting 'unstable_now'").
            if (/[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) return "react";
            return "vendor";
          }
        },
        chunkFileNames: "assets/[name]-[hash].js",
        entryFileNames: "assets/[name]-[hash].js",
        assetFileNames: "assets/[name]-[hash].[ext]",
      },
    },
    chunkSizeWarningLimit: 500,
    cssCodeSplit: true,
    sourcemap: false,
  },
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://localhost:8000",
        changeOrigin: true,
      },
    },
  },
});
