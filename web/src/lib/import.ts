import { parseRepos } from "../../../src/core/extraction.ts";
import {
  dedupeRepos,
  type MarkdownDocument,
} from "../../../src/core/extraction.ts";
import type { RepoPair } from "../../../src/core/types.ts";

/**
 * Browser file import. Everything here uses the File API only; no Markdown
 * content ever leaves the device.
 */

export interface ImportedFile {
  /** Relative path (folder imports) or plain file name, used as the source label. */
  path: string;
  text: string;
}

export interface ImportOutcome {
  files: ImportedFile[];
  /** Human-readable problems: unsupported files, unreadable files, empty picks. */
  problems: string[];
}

export const MARKDOWN_EXTENSIONS = [".md", ".markdown"] as const;

export function isMarkdownFile(name: string): boolean {
  const lower = name.toLowerCase();
  return MARKDOWN_EXTENSIONS.some((extension) => lower.endsWith(extension));
}

/** Deterministic relative-path ordering, matching the CLI's sorted walk. */
export function sortByPath(files: readonly ImportedFile[]): ImportedFile[] {
  return [...files].sort((a, b) => a.path.localeCompare(b.path));
}

async function readFiles(
  entries: ReadonlyArray<{ file: File; path: string }>,
  problems: string[],
): Promise<ImportedFile[]> {
  const read = await Promise.all(
    entries.map(async ({ file, path }): Promise<ImportedFile | null> => {
      try {
        return { path, text: await file.text() };
      } catch (error) {
        problems.push(
          `Cannot read ${path} (${error instanceof Error ? error.message : String(error)})`,
        );
        return null;
      }
    }),
  );
  return read.filter((value): value is ImportedFile => value !== null);
}

/** Read a flat list of picked files, ignoring anything that is not Markdown. */
export async function readFileList(
  files: readonly File[],
): Promise<ImportOutcome> {
  const problems: string[] = [];
  const chosen = files.filter((file) => isMarkdownFile(file.name));
  const skipped = files.length - chosen.length;
  if (skipped > 0)
    problems.push(
      `Skipped ${skipped} file${skipped === 1 ? "" : "s"} that ${skipped === 1 ? "is" : "are"} not Markdown (.md, .markdown).`,
    );
  const imported = await readFiles(
    chosen.map((file) => ({
      file,
      path: file.webkitRelativePath || file.name,
    })),
    problems,
  );
  if (!imported.length && !problems.length)
    problems.push("No Markdown files were found in the selection.");
  return { files: sortByPath(imported), problems };
}

interface DirectoryEntryLike {
  readonly kind: "file" | "directory";
  readonly name: string;
}

interface DirectoryHandleLike {
  readonly kind: "directory";
  readonly name: string;
  values: () => AsyncIterableIterator<
    DirectoryEntryLike & {
      getFile?: () => Promise<File>;
    }
  >;
}

/** Narrow the File System Access API without `any` at the call site. */
export interface DirectoryPickerWindow {
  showDirectoryPicker?: (options?: {
    mode?: "read" | "readwrite";
  }) => Promise<DirectoryHandleLike>;
}

export function supportsDirectoryPicker(
  view: unknown = typeof window === "undefined" ? undefined : window,
): boolean {
  return (
    typeof (view as DirectoryPickerWindow | undefined)?.showDirectoryPicker ===
    "function"
  );
}

export interface PickedDirectory {
  name: string;
  files: File[];
  /** Relative paths parallel to `files`, prefixed with the folder name. */
  paths: string[];
}

/**
 * Recursively collect Markdown files from a directory handle, skipping hidden
 * files and directories to match the CLI walker.
 */
export async function collectFromHandle(
  handle: DirectoryHandleLike,
): Promise<PickedDirectory> {
  const files: File[] = [];
  const paths: string[] = [];
  const walk = async (
    current: DirectoryHandleLike,
    prefix: string,
  ): Promise<void> => {
    for await (const entry of current.values()) {
      if (entry.name.startsWith(".")) continue;
      const path = `${prefix}${entry.name}`;
      if (entry.kind === "directory") {
        if (entry.name === "node_modules") continue;
        await walk(entry as DirectoryHandleLike, `${path}/`);
      } else if (isMarkdownFile(entry.name) && entry.getFile) {
        files.push(await entry.getFile());
        paths.push(path);
      }
    }
  };
  await walk(handle, `${handle.name}/`);
  return { name: handle.name, files, paths };
}

export async function readDirectoryHandle(
  handle: DirectoryHandleLike,
): Promise<ImportOutcome> {
  const problems: string[] = [];
  const collected = await collectFromHandle(handle);
  if (!collected.files.length)
    return {
      files: [],
      problems: [`No Markdown files were found in ${collected.name}.`],
    };
  const imported = await readFiles(
    collected.files.map((file, index) => ({
      file,
      path: collected.paths[index] ?? file.name,
    })),
    problems,
  );
  return { files: sortByPath(imported), problems };
}

/** Combine several import batches into one deterministic document list. */
export function mergeImports(batches: readonly ImportOutcome[]): {
  documents: MarkdownDocument[];
  problems: string[];
} {
  const byPath = new Map<string, ImportedFile>();
  const problems: string[] = [];
  for (const batch of batches) {
    problems.push(...batch.problems);
    for (const file of batch.files) byPath.set(file.path, file);
  }
  const documents = sortByPath([...byPath.values()]).map(
    (file): MarkdownDocument => ({ source: file.path, text: file.text }),
  );
  return { documents, problems };
}

/** Preview result: deduplicated repositories plus everything that went wrong. */
export interface PreviewModel {
  documents: MarkdownDocument[];
  repos: RepoPair[];
  problems: string[];
}

export function buildPreview(
  documents: readonly MarkdownDocument[],
  problems: readonly string[],
): PreviewModel {
  const pairs = documents.flatMap((document) =>
    parseRepos(document.text).map((pair): RepoPair => ({
      owner: pair.owner,
      repo: pair.repo,
      sources: [document.source],
    })),
  );
  return {
    documents: [...documents],
    repos: dedupeRepos(pairs),
    problems: [...problems],
  };
}
