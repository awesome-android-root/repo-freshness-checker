import tailwindcss from "@tailwindcss/vite";
import preact from "@preact/preset-vite";
import { defineConfig } from "vite";

/**
 * Static browser build of the Repo Freshness Checker.
 *
 * - `root` is `web/`, and `outDir` is `dist/web`, cleared on each build.
 * - Sourcemaps are emitted without a `sourceMappingURL` comment, so browsers
 *   fetch them only when DevTools is open.
 * - `base` is configurable for subpath hosting such as GitHub Pages:
 *   `RFC_WEB_BASE=/repo-freshness-checker/ bun run web:build`.
 */
const base = process.env.RFC_WEB_BASE ?? "/";

export default defineConfig({
  root: "web",
  base,
  plugins: [preact(), tailwindcss()],
  build: {
    outDir: "../dist/web",
    emptyOutDir: true,
    target: "es2022",
    sourcemap: "hidden",
    reportCompressedSize: false,
  },
  server: {
    host: "0.0.0.0",
    port: 5173,
    strictPort: false,
    // Served through a proxied preview host in sandboxed environments.
    allowedHosts: true,
  },
  preview: {
    host: "0.0.0.0",
    port: 4173,
    strictPort: false,
    allowedHosts: true,
  },
});
