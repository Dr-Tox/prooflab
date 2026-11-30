import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
export default defineConfig({
  base: process.env.BASE_PATH || "/",
  worker: { format: "es" },
  // Keep Harper's relative WASM URLs beside its package, not in .vite/deps.
  optimizeDeps: { exclude: ["harper.js"] },
  plugins: [
    {
      name: "prooflab-release-metadata",
      generateBundle() {
        this.emitFile({
          type: "asset",
          fileName: "release.json",
          source:
            JSON.stringify({
              version: "3.2.0-beta.4",
              commit: process.env.GITHUB_SHA || "local",
              harper: "3.0.0",
            }) + "\n",
        });
      },
    },
    {
      name: "prooflab-local-development-csp",
      apply: "serve",
      transformIndexHtml(html, context) {
        if (!context.server) return html; // Production preview keeps the production CSP.
        // Vite's local React preamble/styles and loopback HMR only; never emitted by build.
        return html
          .replace(
            "script-src 'self' 'wasm-unsafe-eval'",
            "script-src 'self' 'wasm-unsafe-eval' 'unsafe-inline'",
          )
          .replace("style-src 'self'", "style-src 'self' 'unsafe-inline'")
          .replace(
            "connect-src 'self'",
            "connect-src 'self' ws://localhost:* ws://127.0.0.1:*",
          );
      },
    },
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "prompt",
      injectRegister: "auto",
      manifest: {
        name: "ProofLab — Private Scientific Writing",
        short_name: "ProofLab",
        description: "Private, local scientific proofreading",
        theme_color: "#175CD3",
        background_color: "#f4f6fa",
        display: "standalone",
        icons: [
          {
            src: "icon-192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any maskable",
          },
          {
            src: "icon.svg",
            sizes: "any",
            type: "image/svg+xml",
            purpose: "any",
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,wasm,txt}"],
        maximumFileSizeToCacheInBytes: 30000000,
        cleanupOutdatedCaches: true,
        // Optional ML weights are never precached and download only after a click.
        runtimeCaching: [
          {
            urlPattern: /\/ml-models\//,
            handler: "CacheFirst",
            options: {
              cacheName: "prooflab-optional-ml-model",
              expiration: { maxEntries: 16 },
            },
          },
          {
            urlPattern: /\/ml-runtime\//,
            handler: "CacheFirst",
            options: {
              cacheName: "prooflab-optional-ml-runtime",
              expiration: { maxEntries: 16 },
            },
          },
        ],
      },
    }),
  ],
  test: { include: ["src/**/*.test.ts"] },
});
