import type { RepoPair } from "./types.ts";

const GITHUB_URL =
  /https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)\/([A-Za-z0-9._-]+)/gi;

/** GitHub website routes that are never repository owners. */
const TOP_LEVEL_ROUTES = new Set(
  "about account apps blog codespaces collections contact copilot customer-stories dashboard deals docs enterprise events explore features gists git-guides issues join login logout marketplace new notifications oauth orgs pricing pulls reads search security settings site sponsors solutions teams topics trending u users".split(
    " ",
  ),
);

const TRAILING_PUNCTUATION = /[.,;:!?'"`\)\]\}]+$/;

const validOwner = (owner: string): boolean =>
  owner.length <= 39 && !TOP_LEVEL_ROUTES.has(owner.toLowerCase());

const validRepo = (repo: string): boolean =>
  repo.length > 0 && repo.length <= 100 && repo !== "." && repo !== "..";

/**
 * Clean a captured repository segment: drop trailing sentence punctuation and
 * an optional `.git` suffix (in either order), e.g. "repo.git." -> "repo".
 */
function cleanRepo(raw: string): string {
  let repo = raw.replace(TRAILING_PUNCTUATION, "");
  repo = repo.replace(/\.git$/i, "");
  repo = repo.replace(TRAILING_PUNCTUATION, "");
  return repo;
}

/**
 * Deduplicate case-insensitively, keeping the first-seen original casing and
 * merging the Markdown source files of duplicates.
 */
export function dedupeRepos(pairs: readonly RepoPair[]): RepoPair[] {
  const unique = new Map<string, RepoPair>();
  for (const pair of pairs) {
    const key = `${pair.owner}/${pair.repo}`.toLowerCase();
    const existing = unique.get(key);
    if (!existing) {
      unique.set(key, pair);
      continue;
    }
    const sources = [...existing.sources];
    for (const source of pair.sources)
      if (!sources.includes(source)) sources.push(source);
    unique.set(key, { owner: existing.owner, repo: existing.repo, sources });
  }
  return [...unique.values()];
}

/**
 * Extract GitHub repository pairs from Markdown text. Handles `.git`
 * suffixes, trailing punctuation, `www.` hosts, and ignores website routes
 * such as github.com/settings or github.com/features/x.
 */
export function parseRepos(contents: string): RepoPair[] {
  const output: RepoPair[] = [];
  for (const match of contents.matchAll(GITHUB_URL)) {
    const owner = match[1];
    const rawRepo = match[2];
    if (!owner || !rawRepo) continue;
    const repo = cleanRepo(rawRepo);
    if (!validOwner(owner) || !validRepo(repo)) continue;
    output.push({ owner, repo, sources: [] });
  }
  return dedupeRepos(output);
}

/** One Markdown document as text plus the name it is reported under. */
export interface MarkdownDocument {
  /** Display/source identifier: a file path for the CLI, a name in the browser. */
  source: string;
  text: string;
}

/**
 * Parse a deterministic list of documents and attribute every repository to
 * the document(s) it appeared in. Discovery order is preserved, so the first
 * document always wins the first-seen casing of a repository.
 */
export function extractPairs(
  documents: readonly MarkdownDocument[],
): RepoPair[] {
  const parsed: RepoPair[] = [];
  for (const document of documents) {
    for (const pair of parseRepos(document.text)) {
      parsed.push({
        owner: pair.owner,
        repo: pair.repo,
        sources: [document.source],
      });
    }
  }
  return dedupeRepos(parsed);
}

export interface ExtractResult {
  repos: RepoPair[];
  problems: string[];
}
