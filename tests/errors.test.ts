import { expect, test } from "bun:test";
import { errorMessage } from "../src/core/errors.ts";
import { parseTimestamp } from "../src/core/github.ts";

test("unknown errors have safe, readable messages", () => {
  expect(errorMessage(new Error("offline"))).toBe("offline");
  expect(errorMessage({ message: "unavailable" })).toBe("unavailable");
  expect(errorMessage({ message: 42 })).toBe("unknown error");
  expect(errorMessage(null)).toBe("unknown error");
});

test("timestamps reject rollover and unsupported formats", () => {
  expect(parseTimestamp("2020-02-29T03:04:05Z")?.toISOString()).toBe(
    "2020-02-29T03:04:05.000Z",
  );
  expect(parseTimestamp("2020-02-30T03:04:05Z")).toBeNull();
  expect(parseTimestamp("2020-02-29T03:04:05.000Z")).toBeNull();
  expect(parseTimestamp("not a date")).toBeNull();
});
