import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { errorMessage } from "../core/errors.ts";
import { extractPairs, type MarkdownDocument } from "../core/extraction.ts";
import type { RepoPair } from "../core/types.ts";

export interface ExtractResult {
  repos: RepoPair[];
  problems: string[];
}

/**
 * CLI-only input handling: read Markdown files from disk and expand input
 * paths. The pure parser lives in `src/core/extraction.ts` so the browser can
 * reuse it with `File` objects instead of filesystem paths.
 */

/** Parse a list of files, tracking the source file of each repository. */
export async function extractRepos(
  filepaths: readonly string[],
): Promise<ExtractResult> {
  const problems: string[] = [];
  const documents: MarkdownDocument[] = await Promise.all(
    filepaths.map(async (filepath): Promise<MarkdownDocument> => {
      try {
        return { source: filepath, text: await readFile(filepath, "utf8") };
      } catch (error) {
        problems.push(`Cannot read ${filepath} (${errorMessage(error)})`);
        return { source: filepath, text: "" };
      }
    }),
  );
  return { repos: extractPairs(documents), problems };
}

/** Recursively find Markdown files, skipping hidden files and directories. */
export async function findMarkdownFiles(folder: string): Promise<string[]> {
  const output: string[] = [];
  const walk = async (directory: string): Promise<void> => {
    let entries;
    try {
      entries = await readdir(directory, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const path = join(directory, entry.name);
      if (entry.isDirectory()) await walk(path);
      else if (entry.isFile() && entry.name.toLowerCase().endsWith(".md"))
        output.push(path);
    }
  };
  await walk(folder);
  return output.sort();
}

/** Expand input paths into concrete Markdown files, deduplicated. */
export async function expandInputPaths(
  paths: readonly string[],
): Promise<{ files: string[]; problems: string[] }> {
  const problems: string[] = [];
  const expanded: string[] = [];
  const seen = new Set<string>();
  const push = (path: string): void => {
    if (!seen.has(path)) {
      seen.add(path);
      expanded.push(path);
    }
  };
  for (const path of paths) {
    let info;
    try {
      info = await stat(path);
    } catch (error) {
      problems.push(`Cannot access input ${path} (${errorMessage(error)})`);
      continue;
    }
    if (info.isDirectory()) {
      for (const file of await findMarkdownFiles(path)) push(file);
    } else if (info.isFile()) {
      push(path);
    } else {
      problems.push(`Skipping ${path} (not a file or directory)`);
    }
  }
  return { files: expanded, problems };
}
