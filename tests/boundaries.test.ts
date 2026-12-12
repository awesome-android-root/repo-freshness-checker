import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

/**
 * The browser build imports `src/core` and the pure renderers. Those modules
 * must stay free of `node:*` so the web bundle never needs a polyfill.
 */
const SHARED = [
  "src/constants.ts",
  "src/core/errors.ts",
  "src/core/types.ts",
  "src/core/extraction.ts",
  "src/core/classification.ts",
  "src/core/format.ts",
  "src/core/time.ts",
  "src/core/github.ts",
  "src/core/processing.ts",
  "src/reports/markdown.ts",
  "src/reports/html.ts",
  "src/reports/render.ts",
];

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

async function source(path: string): Promise<string> {
  return readFile(join(root, path), "utf8");
}

test("shared modules stay browser-safe and Node config stays CLI-only", async () => {
  for (const path of SHARED) {
    const text = await source(path);
    assert.ok(!/from\s+"node:/.test(text), `${path} imports node:*`);
    assert.ok(
      !/import\s*\(\s*["']node:/.test(text),
      `${path} dynamically imports node:*`,
    );
  }

  // Extraction is pure; the filesystem walkers live in the CLI graph.
  const extraction = await source("src/core/extraction.ts");
  assert.ok(extraction.includes("export function parseRepos"));
  assert.ok(extraction.includes("export function dedupeRepos"));
  assert.ok(!extraction.includes("findMarkdownFiles"));
  const cliFiles = await source("src/cli/files.ts");
  for (const name of ["extractRepos", "findMarkdownFiles", "expandInputPaths"])
    assert.ok(cliFiles.includes(name), `${name} moved into src/cli/files.ts`);

  // Reports: pure renderers separate from the atomic writer.
  assert.ok(
    !(await source("src/reports/markdown.ts")).includes("writeTextAtomic"),
  );
  assert.ok(!(await source("src/reports/html.ts")).includes("writeTextAtomic"));
  assert.ok((await source("src/reports/files.ts")).includes("writeTextAtomic"));

  // Node-only configuration must not be reachable from the shared constants.
  const constants = await source("src/constants.ts");
  assert.ok(!constants.includes("homedir"));
  assert.ok((await source("src/cli/config.ts")).includes("homedir"));

  // The web app reads File objects, not filesystem paths.
  const entries = await readdir(join(root, "web", "src"));
  assert.ok(entries.includes("App.tsx"));
});
