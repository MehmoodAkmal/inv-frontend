import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import manifest from "./pwa.manifest.js";
import { chunkFileNames, manualChunks } from "./vite.chunks.js";

// Installable app shell that also opens offline (the Counter keeps its own
// data in IndexedDB). The service worker is registered only in production
// builds (src/main.jsx); API answers are never cached by it. A new version
// waits for "Update now" (src/pwa/updates.js); it never reloads by itself.
const pwa = VitePWA({
  strategies: "generateSW",
  registerType: "prompt",
  injectRegister: false,
  includeAssets: ["favicon.svg", "logo.svg", "apple-touch-icon.png"],
  manifest,
  workbox: {
    // wasm: the camera scanner's reader, so it also works offline
    globPatterns: ["**/*.{js,css,html,svg,png,ico,woff2,wasm}"],
    // The PDF chunk itself IS saved for offline: after a release its old file is
    // gone from the server, and an app still waiting for "Update now" needs it.
    globIgnores: ["**/pdf-unused-*"],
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

// Names this release (src/utils/appBuild.js): the commit on Vercel, else the
// build time. A new value makes the app retry refused offline sales once.
const appBuild = process.env.VERCEL_GIT_COMMIT_SHA || new Date().toISOString();

export default defineConfig({
  define: { __APP_BUILD__: JSON.stringify(appBuild) },
  plugins: [react(), pwa],
  optimizeDeps: {
    include: ["recharts"],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks,
        chunkFileNames,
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
