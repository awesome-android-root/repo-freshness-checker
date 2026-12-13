import assert from "node:assert/strict";
import { test } from "bun:test";
import type { ProcessResult } from "../src/core/types.ts";
import { decodeLastScan, encodeLastScan } from "../web/src/lastScan.ts";

const result = (): ProcessResult => ({
  results: [
    {
      name: "owner/repo",
      url: "https://github.com/owner/repo",
      date: new Date("2025-01-02T03:04:05.000Z"),
      archived: false,
      stars: 12,
      sources: ["README.md"],
    },
    {
      name: "owner/unknown",
      url: "https://github.com/owner/unknown",
      date: null,
      archived: true,
      stars: 0,
      sources: ["docs.md", "README.md"],
    },
  ],
  errors: [
    {
      name: "owner/gone",
      url: "https://github.com/owner/gone",
      error: "Not Found",
    },
  ],
  cancelled: false,
  unprocessed: 0,
});

test("a saved run round-trips with real Date objects", () => {
  const stored = decodeLastScan(encodeLastScan(3, result()));
  assert.ok(stored);
  assert.equal(stored.total, 3);
  assert.equal(stored.result.results.length, 2);
  const first = stored.result.results[0];
  assert.ok(first?.date instanceof Date);
  assert.equal(first.date.toISOString(), "2025-01-02T03:04:05.000Z");
  assert.equal(stored.result.results[1]?.date, null);
  assert.deepEqual(stored.result.results[1]?.sources, ["docs.md", "README.md"]);
  assert.equal(stored.result.errors[0]?.error, "Not Found");
  assert.equal(stored.result.cancelled, false);
});

test("an absent value reads as no run", () => {
  assert.equal(decodeLastScan(null), null);
  assert.equal(decodeLastScan(""), null);
});

test("a damaged or foreign value is ignored instead of crashing the page", () => {
  assert.equal(decodeLastScan("{not json"), null);
  assert.equal(decodeLastScan(JSON.stringify({ total: 1 })), null);
  const stored = decodeLastScan(
    JSON.stringify({
      total: 1,
      results: [{ name: "a/b", date: "nonsense", stars: "many" }],
    }),
  );
  assert.equal(stored?.result.results[0]?.date, null);
  assert.equal(stored?.result.results[0]?.stars, 0);
  assert.deepEqual(stored?.result.results[0]?.sources, []);
});
