import assert from "node:assert/strict";
import { test } from "bun:test";
import { bucketForDays, statusLabel } from "../src/core/classification.ts";
import { renderHtmlReport } from "../src/reports/html.ts";
import { renderMarkdownReport } from "../src/reports/markdown.ts";
import type { RepoRecord } from "../src/core/types.ts";

const now = new Date("2024-06-01T12:00:00Z");
const record = (
  name: string,
  days: number | null,
  archived = false,
): RepoRecord => ({
  name,
  url: `https://github.com/${name}`,
  date: days === null ? null : new Date(now.getTime() - days * 86_400_000),
  archived,
  stars: 3,
  sources: [],
});

test("health categories: active under 12 months, aging, stale at 18, archived", () => {
  // Boundaries: 364 days is active, 365 starts aging, 548 starts stale.
  for (const [days, category] of [
    [364, "active"],
    [365, "aging"],
    [547, "aging"],
    [548, "stale"],
  ] as const)
    assert.equal(bucketForDays(days), category, `${days}d`);
  assert.equal(statusLabel(null, false), null);
  assert.equal(statusLabel(10, false), "Active");
  assert.equal(statusLabel(null, true), "Archived");
});

test("Markdown report: flags first, incomplete accounting", () => {
  const markdown = renderMarkdownReport(
    [
      record("o/active", 10),
      record("o/unknown", null),
      record("o/fresh", 20),
      record("o/weekly", 30),
      record("o/aging", 500),
      record("o/stale", 6 * 365),
      record("o/archived", 1, true),
      record("o/old", 4 * 365),
    ],
    [{ name: "o/dead", url: "https://github.com/o/dead", error: "Timeout" }],
    { now, cancelled: true, total: 10 },
  );
  // Stale, then aging, archived, active; no date last.
  const names = [...markdown.matchAll(/^\|\s*\d+\s+\|\s*\[([^\]]+)\]\(/gm)].map(
    (m) => m[1] ?? "",
  );
  assert.deepEqual(names.slice(0, 4), [
    "o/stale",
    "o/old",
    "o/aging",
    "o/archived",
  ]);
  for (const token of ["Incomplete report", "9 of 10", "1 unprocessed"])
    assert.ok(markdown.includes(token), token);
});

test("HTML report is self-contained and XSS-safe", () => {
  const html = renderHtmlReport(
    [record("<img src=x onerror=alert(1)>", 10)],
    [
      {
        name: "o/<b>bad</b>",
        url: "https://github.com/o/bad",
        error: "<script>alert(1)</script>",
      },
    ],
    { now },
  );
  assert.ok(html.includes("window.__ROWS__") && html.includes("textContent"));
  assert.ok(html.includes("aria-sort") && html.includes("Unreachable"));
  assert.ok(!html.includes("<img"));
  assert.ok(!html.includes("<script>alert"));
  assert.ok(!html.includes('src="http'));
  assert.ok(!html.replaceAll("https://github.com", "").includes('href="http'));
});
