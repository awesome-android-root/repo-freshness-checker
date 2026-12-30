import { expect, test } from "bun:test";
import { PAGE_SIZE, visibleCount } from "../web/src/page.ts";

test("large scans render one page initially and can reveal every result", () => {
  expect(visibleCount(250, 1)).toBe(PAGE_SIZE);
  expect(visibleCount(250, 2)).toBe(200);
  expect(visibleCount(250, 3)).toBe(250);
  expect(visibleCount(9, 1)).toBe(9);
  expect(visibleCount(0, 1)).toBe(0);
});
