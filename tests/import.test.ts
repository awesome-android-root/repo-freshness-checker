import assert from "node:assert/strict";
import { test } from "bun:test";
import { readMarkdown, uniqueLabel } from "../web/src/model.ts";

test("same-named files get distinct display labels", () => {
  assert.equal(uniqueLabel("README.md", new Set()), "README.md");
  assert.equal(
    uniqueLabel("README.md", new Set(["README.md"])),
    "README (2).md",
  );
  assert.equal(
    uniqueLabel("README.md", new Set(["README.md", "README (2).md"])),
    "README (3).md",
  );
  assert.equal(uniqueLabel("NOTES", new Set(["NOTES"])), "NOTES (2)");
});

test("two files with the same name keep distinct identities", async () => {
  const first = new File(["# a"], "README.md");
  const second = new File(["# b"], "README.md");
  const { docs } = await readMarkdown([first, second]);
  assert.equal(docs.length, 2);
  assert.notEqual(docs[0]?.id, docs[1]?.id);
  assert.notEqual(docs[0]?.signature, docs[1]?.signature);
});

test("non-Markdown files are skipped with a warning", async () => {
  const { docs, problems } = await readMarkdown([
    new File(["x"], "notes.txt"),
    new File(["# a"], "a.md"),
  ]);
  assert.deepEqual(
    docs.map((doc) => doc.source),
    ["a.md"],
  );
  assert.equal(problems.length, 1);
});

test("re-selecting the same file yields the same signature", async () => {
  const a = await readMarkdown([new File(["# a"], "a.md")]);
  const b = await readMarkdown([new File(["# a"], "a.md")]);
  assert.equal(a.docs[0]?.signature, b.docs[0]?.signature);
});
