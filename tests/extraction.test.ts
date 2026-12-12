import assert from "node:assert/strict";
import { test } from "bun:test";
import { dedupeRepos, parseRepos } from "../src/core/extraction.ts";

test("normalizes GitHub URLs and rejects website routes", () => {
  for (const text of [
    "https://github.com/o/r.git",
    "see https://github.com/o/r.git. done",
    "[link](https://github.com/o/r)",
    "https://github.com/o/r/issues/123",
    "https://github.com/o/r/tree/main/src/x.ts",
    "https://github.com/o/r?tab=readme-ov_file#readme",
    "https://www.github.com/o/r!",
    "HTTPS://GitHub.com/Owner/Repo",
  ])
    assert.equal(parseRepos(text).length, 1, text);
  assert.deepEqual(parseRepos("https://github.com/o/r.git"), [
    { owner: "o", repo: "r", sources: [] },
  ]);
  assert.deepEqual(parseRepos("HTTPS://GitHub.com/Owner/Repo"), [
    { owner: "Owner", repo: "Repo", sources: [] },
  ]);
  for (const text of [
    "https://github.com/settings/profile",
    "https://github.com/features/copilot",
    "https://github.com/orgs/foo/repositories",
    "https://gitlab.com/o/r",
    "https://github.com/o/..",
  ])
    assert.deepEqual(parseRepos(text), [], text);

  // Repos resolve only from real github.com URLs; bare owner/repo text never
  // resolves (a markdown link is fine - it resolves through its URL).
  for (const text of [
    "awesome-android-root/awesome-android-root",
    "link to owner/repo here",
    "unitycatalog/unitycatalog",
    "Restore/app.",
  ])
    assert.deepEqual(parseRepos(text), [], text);
  assert.deepEqual(
    parseRepos(
      "[awesome-android-root/awesome-android-root](https://github.com/awesome-android-root/awesome-android-root)",
    ),
    [
      {
        owner: "awesome-android-root",
        repo: "awesome-android-root",
        sources: [],
      },
    ],
  );

  const merged = dedupeRepos([
    { owner: "Owner", repo: "Repo", sources: ["a.md"] },
    { owner: "owner", repo: "repo", sources: ["b.md"] },
    { owner: "OWNER", repo: "REPO", sources: ["c.md"] },
  ]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0]?.owner, "Owner");
  assert.deepEqual(merged[0]?.sources, ["a.md", "b.md", "c.md"]);
});
