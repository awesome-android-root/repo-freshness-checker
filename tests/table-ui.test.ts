import { afterEach, beforeEach, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { RepoTable } from "../web/src/Table.tsx";
import type { RepoRecord } from "../src/core/types.ts";

const browser = new Window({ url: "https://example.test" });
const original = Object.fromEntries(
  ["window", "document", "navigator"].map((key) => [
    key,
    Object.getOwnPropertyDescriptor(globalThis, key),
  ]),
);
beforeEach(() => {
  for (const [key, value] of Object.entries({
    window: browser,
    document: browser.document,
    navigator: browser.navigator,
  }))
    Object.defineProperty(globalThis, key, { configurable: true, value });
});

const now = new Date("2026-12-30T00:00:00Z");
const results: RepoRecord[] = [
  {
    name: "owner/old",
    url: "https://github.com/owner/old",
    date: new Date("2020-01-01T00:00:00Z"),
    archived: false,
    stars: 1,
    sources: ["older.md"],
  },
  {
    name: "owner/new",
    url: "https://github.com/owner/new",
    date: new Date("2026-12-01T00:00:00Z"),
    archived: false,
    stars: 20,
    sources: ["newer.md"],
  },
];
const host = browser.document.createElement("div");
browser.document.body.append(host);
afterEach(() => {
  act(() => render(null, host));
  for (const [key, descriptor] of Object.entries(original)) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

test("mobile sort changes the card order; details open beside the chosen card", () => {
  act(() =>
    render(
      h(RepoTable, { results, now, filter: "all", onFilter: () => {} }),
      host,
    ),
  );
  const cards = () => [...host.querySelectorAll(".repo-card")];
  expect(cards()[0]?.textContent).toContain("owner/old");

  const sort = host.querySelector(
    "#mobile-sort",
  ) as unknown as HTMLSelectElement | null;
  expect(sort).not.toBeNull();
  act(() => {
    if (!sort) return;
    sort.value = "stars:true";
    sort.dispatchEvent(
      new browser.Event("change", { bubbles: true }) as unknown as Event,
    );
  });
  expect(cards()[0]?.textContent).toContain("owner/new");

  act(() => {
    cards()[0]?.dispatchEvent(new browser.Event("click", { bubbles: true }));
  });
  const first = host.querySelector(".repo-cards li");
  expect(first?.querySelector(".mobile-detail")?.textContent).toContain(
    "owner/new",
  );
  expect(cards()[0]?.getAttribute("aria-expanded")).toBe("true");

  act(() =>
    (
      first?.querySelector(
        '[aria-label="Close details"]',
      ) as unknown as HTMLButtonElement | null
    )?.click(),
  );
  expect(first?.querySelector(".mobile-detail")).toBeNull();
  expect(browser.document.activeElement === cards()[0]).toBe(true);
});

test("pagination limits DOM rows, not exports or filtered results", () => {
  const many = Array.from({ length: 101 }, (_, index): RepoRecord => ({
    ...results[0]!,
    name: `owner/repo-${index}`,
    url: `https://github.com/owner/repo-${index}`,
  }));
  let visible: readonly RepoRecord[] = [];
  act(() =>
    render(
      h(RepoTable, {
        results: many,
        now,
        filter: "all",
        onFilter: () => {},
        onView: (rows) => {
          visible = rows;
        },
      }),
      host,
    ),
  );
  expect(host.querySelectorAll(".repo-card")).toHaveLength(100);
  expect(visible).toHaveLength(101);
  const next = [...host.querySelectorAll("button")].find((button) =>
    button.textContent?.includes("Show next"),
  );
  act(() => next?.click());
  expect(host.querySelectorAll(".repo-card")).toHaveLength(101);
  expect(visible).toHaveLength(101);
});

test("keyboard actions inside a desktop row do not toggle its details", () => {
  act(() =>
    render(
      h(RepoTable, { results, now, filter: "all", onFilter: () => {} }),
      host,
    ),
  );
  const row = host.querySelector(".data-table tbody tr");
  act(() => {
    row?.dispatchEvent(new browser.Event("click", { bubbles: true }));
  });
  expect(row?.getAttribute("aria-expanded")).toBe("true");
  const copy = row?.querySelector('[aria-label^="Copy link"]');
  act(() => {
    copy?.dispatchEvent(
      new browser.KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );
  });
  expect(row?.getAttribute("aria-expanded")).toBe("true");
});

test("exports receive fresh data when a rescan keeps the same repository names", () => {
  let rows: readonly RepoRecord[] = [];
  const onView = (next: readonly RepoRecord[]) => {
    rows = next;
  };
  const show = (data: readonly RepoRecord[]) =>
    h(RepoTable, {
      results: data,
      now,
      filter: "all",
      onFilter: () => {},
      onView,
    });
  act(() => render(show(results), host));
  expect(rows[0]?.stars).toBe(1);
  act(() => render(show([{ ...results[0]!, stars: 99 }, results[1]!]), host));
  expect(rows[0]?.stars).toBe(99);
});
