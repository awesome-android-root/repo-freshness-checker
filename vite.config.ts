import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import browserslist from "browserslist";
import tailwindcss from "@tailwindcss/vite";
import preact from "@preact/preset-vite";
import { defineConfig, type Plugin } from "vite";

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

/**
 * The JS build target, derived from the `browserslist` field in package.json
 * (currently `baseline 2025`). Each browser keeps its lowest supported version,
 * written the way Vite and esbuild name targets, e.g. `chrome141`, `safari26.2`.
 */
function buildTargets(): string[] {
  const names: Record<string, string> = {
    chrome: "chrome",
    edge: "edge",
    firefox: "firefox",
    safari: "safari",
    ios_saf: "ios",
  };
  const floors = new Map<string, number>();
  const root = fileURLToPath(new URL(".", import.meta.url));
  for (const entry of browserslist(undefined, { path: root })) {
    const [name, version] = entry.split(" ");
    const browser = name ? names[name] : undefined;
    if (!browser || !version) continue;
    // Ranges such as "26.6-26.7" start at the first version.
    const value = Number.parseFloat(version.split("-")[0] ?? version);
    floors.set(browser, Math.min(floors.get(browser) ?? Infinity, value));
  }
  return [...floors].map(([browser, value]) => `${browser}${value}`);
}

/**
 * Emits `sw.js` for offline support. The precache list is the app shell plus
 * every emitted and public file, and VERSION hashes their names and contents,
 * so any change to the build produces a new cache.
 */
function serviceWorker(): Plugin {
  const webRoot = fileURLToPath(new URL("./web/", import.meta.url));
  const publicRoot = join(webRoot, "public");
  return {
    name: "rfc-service-worker",
    apply: "build",
    generateBundle(_options, bundle) {
      const publicFiles = readdirSync(publicRoot, { recursive: true })
        .map(String)
        .filter((file) => statSync(join(publicRoot, file)).isFile());
      const sources = new Map<string, string | Uint8Array>();
      for (const [file, item] of Object.entries(bundle)) {
        if (file.endsWith(".map")) continue;
        sources.set(file, item.type === "chunk" ? item.code : item.source);
      }
      for (const file of publicFiles)
        sources.set(file, readFileSync(join(publicRoot, file)));

      const files = [...sources.keys()].sort();
      const hash = createHash("sha256");
      for (const file of files) {
        hash.update(file);
        hash.update(sources.get(file) ?? "");
      }
      const version = hash.digest("hex").slice(0, 12);
      const urls = [base, ...files.map((file) => base + file)];
      const template = readFileSync(join(webRoot, "service-worker.js"), "utf8");
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source: template
          .replace('"__VERSION__"', JSON.stringify(version))
          .replace("__PRECACHE__", JSON.stringify(urls)),
      });
    },
  };
}

export default defineConfig({
  root: "web",
  base,
  plugins: [preact(), tailwindcss(), serviceWorker()],
  build: {
    outDir: "../dist/web",
    emptyOutDir: true,
    target: buildTargets(),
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
