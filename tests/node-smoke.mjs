// Node 26 can run the erasable TypeScript core directly, without a transpiler.
import assert from "node:assert/strict";
import { dedupeRepos } from "../src/core/extraction.ts";

assert.deepEqual(
  dedupeRepos([
    { owner: "Example", repo: "repo", sources: ["first.md"] },
    { owner: "example", repo: "REPO", sources: ["second.md"] },
  ]),
  [
    {
      owner: "Example",
      repo: "repo",
      sources: ["first.md", "second.md"],
    },
  ],
);
