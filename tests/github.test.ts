import assert from "node:assert/strict";
import { afterEach, test } from "bun:test";
import { errorGroup } from "../src/core/errors.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});
import {
  classifyStatus,
  makeGitHubClient,
  parseTimestamp,
  rateLimitWait,
  RateLimitCoordinator,
} from "../src/core/github.ts";
import type { RepoFailure, ResponseMeta } from "../src/core/types.ts";
import { meta } from "./helpers.ts";

test("classification and wait times follow real response signals", () => {
  assert.ok(parseTimestamp("2020-01-02T03:04:05Z"));
  assert.equal(parseTimestamp("2020-02-30T03:04:05Z"), null);
  const cases: Array<[number, ResponseMeta, string, string | undefined]> = [
    [401, meta(), "unauthorized", undefined],
    [404, meta(), "not_found", undefined],
    [451, meta(), "unavailable", undefined],
    [429, meta(), "rate_limit", undefined],
    [403, meta({ rateLimitRemaining: "0" }), "rate_limit_primary", undefined],
    [403, meta({ retryAfter: "30" }), "rate_limit_secondary", undefined],
    [
      403,
      meta(),
      "rate_limit_secondary",
      "You have exceeded a secondary rate limit",
    ],
    [
      403,
      meta(),
      "rate_limit_secondary",
      "Abuse detection mechanism triggered",
    ],
    // X-RateLimit-Reset alone is NOT a secondary rate limit.
    [403, meta({ rateLimitReset: "1700000000" }), "forbidden", undefined],
    [403, meta(), "forbidden", "Resource not accessible by integration"],
    [503, meta(), "server_error", undefined],
    [422, meta(), "other_error", undefined],
  ];
  for (const [status, headers, expected, message] of cases)
    assert.equal(
      classifyStatus(status, headers, message),
      expected,
      `${status} ${message ?? ""}`,
    );

  assert.equal(
    rateLimitWait("rate_limit", meta({ retryAfter: "12" }), 0, 0),
    12,
  );
  assert.equal(
    rateLimitWait("rate_limit_primary", meta({ rateLimitReset: "100" }), 0, 0),
    102,
  );
  assert.ok(
    rateLimitWait("rate_limit_secondary", meta(), 2, 0) >
      rateLimitWait("rate_limit_secondary", meta(), 0, 0),
  );
});

test("batched responses map to per-repository outcomes", async () => {
  const client = makeGitHubClient("token");
  const seen: Array<{ url: string; init: RequestInit | undefined }> = [];
  let response: Response = new Response(
    JSON.stringify({
      data: {
        r0: {
          pushedAt: "2020-01-02T03:04:05Z",
          stargazerCount: 42,
          isArchived: true,
        },
        r1: null,
        r2: {
          pushedAt: null,
          stargazerCount: 0,
          isArchived: false,
        },
      },
      errors: [
        {
          type: "NOT_FOUND",
          path: ["r1"],
          message: "Could not resolve to a Repository",
        },
      ],
    }),
    { status: 200 },
  );
  globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
    seen.push({ url: String(url), init });
    return response;
  }) as unknown as typeof fetch;

  const batch = await client.fetchBatch([
    { owner: "o", repo: "a" },
    { owner: "o", repo: "b" },
    { owner: "o", repo: "c" },
  ]);
  // One request for the whole batch, and it is a GraphQL POST.
  assert.equal(seen.length, 1);
  assert.equal(seen[0]?.url, "https://api.github.com/graphql");
  assert.equal(seen[0]?.init?.method, "POST");
  assert.equal(batch.infos.length, 3);

  const [first, second, third] = batch.infos;
  assert.ok(
    first?.ok &&
      first.archived &&
      first.stars === 42 &&
      first.pushedAt?.toISOString() === "2020-01-02T03:04:05.000Z",
  );
  // A repository missing from the response keeps its real reason, in place.
  assert.ok(second !== undefined && !second.ok);
  assert.match(second.error, /deleted|private/);
  assert.ok(third?.ok && third.stars === 0 && third.pushedAt === null);

  // The query names every repository and asks for exactly the three fields.
  const body = JSON.parse(String(seen[0]?.init?.body)) as { query: string };
  for (const [alias, repo] of [
    ["r0", "a"],
    ["r1", "b"],
    ["r2", "c"],
  ] as const)
    assert.ok(
      body.query.includes(`${alias}: repository(`) &&
        body.query.includes(`"${repo}"`),
      alias,
    );
  for (const field of ["pushedAt", "stargazerCount", "isArchived"])
    assert.ok(body.query.includes(field), field);
  // REST version headers are not sent to GraphQL.
  const sent = (seen[0]?.init?.headers ?? []) as Array<[string, string]>;
  assert.equal(
    sent.find(([key]) => key === "X-GitHub-Api-Version"),
    undefined,
  );

  const failWith = async (
    value: Response,
  ): Promise<RepoFailure | undefined> => {
    response = value;
    const result = await client.fetchBatch([{ owner: "o", repo: "a" }]);
    // A failed request fails the whole batch, so every entry shares a reason.
    assert.ok(result.infos.every((info) => info === result.infos[0]));
    const info = result.infos[0];
    return info !== undefined && !info.ok ? info : undefined;
  };
  assert.match(
    (await failWith(new Response("", { status: 404 })))?.error ?? "",
    /deleted/,
  );
  assert.equal(
    (await failWith(new Response("", { status: 401 })))?.retry,
    undefined,
  );
  assert.equal(
    (
      await failWith(
        new Response("f", {
          status: 403,
          headers: { "X-RateLimit-Reset": "1700000000" },
        }),
      )
    )?.retry,
    undefined,
  );
  assert.equal(
    (
      await failWith(
        new Response(
          JSON.stringify({
            message: "You have exceeded a secondary rate limit",
          }),
          { status: 403 },
        ),
      )
    )?.retry?.kind,
    "rate-limit",
  );
  assert.equal(
    (await failWith(new Response("", { status: 429 })))?.retry?.kind,
    "rate-limit",
  );
  assert.deepEqual((await failWith(new Response("", { status: 503 })))?.retry, {
    kind: "transient",
  });

  // A 200 whose body is not usable JSON is a per-repository error, not a throw.
  response = new Response("not json", { status: 200 });
  const malformed = await client.fetchBatch([{ owner: "o", repo: "a" }]);
  assert.ok(malformed.infos[0] !== undefined && !malformed.infos[0].ok);

  globalThis.fetch = (async () => {
    const error = new Error("operation timed out");
    error.name = "TimeoutError";
    throw error;
  }) as unknown as typeof fetch;
  const timedOut = (await client.fetchBatch([{ owner: "o", repo: "a" }]))
    .infos[0];
  assert.ok(
    timedOut !== undefined &&
      !timedOut.ok &&
      timedOut.error === "Timeout" &&
      timedOut.retry?.kind === "transient",
  );

  const controller = new AbortController();
  controller.abort();
  globalThis.fetch = (async () => {
    const error = new Error("aborted");
    error.name = "AbortError";
    throw error;
  }) as unknown as typeof fetch;
  const cancelled = (
    await client.fetchBatch([{ owner: "o", repo: "a" }], controller.signal)
  ).infos[0];
  assert.ok(
    cancelled !== undefined &&
      !cancelled.ok &&
      cancelled.error === "Cancelled" &&
      cancelled.retry === undefined,
  );
});

test("token checks and the shared rate-limit coordinator", async () => {
  const client = makeGitHubClient("");
  const anonymous = await client.checkToken("");
  assert.ok(!anonymous.ok && anonymous.limit === 60);
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ login: "octocat" }), {
      status: 200,
      headers: { "X-RateLimit-Limit": "5000", "X-RateLimit-Remaining": "4999" },
    })) as unknown as typeof fetch;
  const valid = await client.checkToken("t");
  assert.ok(valid.ok && valid.login === "octocat" && valid.remaining === 4999);
  globalThis.fetch = (async () =>
    new Response("", { status: 401 })) as unknown as typeof fetch;
  assert.ok(!(await client.checkToken("bad")).ok);

  const controller = new AbortController();
  let waits = 0;
  const coordinator = new RateLimitCoordinator(
    controller.signal,
    async () => {
      waits += 1;
    },
    () => 0,
  );
  coordinator.setInitial({ remaining: 5, resetTs: 100 });
  await coordinator.waitUntilReset(null);
  assert.equal(waits, 0);
  coordinator.setInitial({ remaining: 0, resetTs: 100 });
  await coordinator.waitUntilReset(null);
  assert.equal(waits, 1);
  coordinator.noteResponse(meta({ rateLimitRemaining: "1" }));
  await coordinator.waitUntilReset(null);
  assert.equal(waits, 1);
});

test("out-of-order responses cannot raise the observed quota", async () => {
  const waits: number[] = [];
  const coordinator = new RateLimitCoordinator(
    null,
    async (seconds) => {
      waits.push(seconds);
    },
    () => 0,
  );
  const reply = (remaining: string, reset: string): void =>
    coordinator.noteResponse(
      meta({ rateLimitRemaining: remaining, rateLimitReset: reset }),
    );
  // A late "455" from the same window must not undo the observed "450".
  reply("480", "1000");
  reply("450", "1000");
  reply("455", "1000");
  reply("0", "1000");
  reply("5", "1000");
  await coordinator.waitUntilReset(null);
  assert.equal(waits.length, 1, "still exhausted in the same window");

  // A later reset starts a new window, whose quota is taken as reported.
  const next = new RateLimitCoordinator(
    null,
    async () => {},
    () => 0,
  );
  next.noteResponse(meta({ rateLimitRemaining: "0", rateLimitReset: "1000" }));
  next.noteResponse(meta({ rateLimitRemaining: "5", rateLimitReset: "2000" }));
  let slept = false;
  const probe = new RateLimitCoordinator(
    null,
    async () => {
      slept = true;
    },
    () => 0,
  );
  probe.noteResponse(meta({ rateLimitRemaining: "0", rateLimitReset: "2000" }));
  probe.noteResponse(meta({ rateLimitRemaining: "5", rateLimitReset: "1000" }));
  await probe.waitUntilReset(null);
  assert.equal(
    slept,
    true,
    "an older window is stale and must not reset the quota",
  );
});

test("GraphQL errors map to retry policy and never throw", async () => {
  const send = (body: string) => {
    globalThis.fetch = (async () =>
      new Response(body, { status: 200 })) as unknown as typeof fetch;
    return makeGitHubClient("token").fetchBatch([
      { owner: "o", repo: "a" },
      { owner: "o", repo: "b" },
    ]);
  };
  const rateLimited = await send(
    JSON.stringify({
      data: { r0: null, r1: null },
      errors: [{ type: "RATE_LIMITED", path: ["r0"], message: "limit" }],
    }),
  );
  assert.deepEqual(
    rateLimited.infos[0] &&
      !rateLimited.infos[0].ok &&
      rateLimited.infos[0].retry,
    {
      kind: "rate-limit",
      limit: "rate_limit",
    },
  );
  // The alias without an error is malformed, not retryable.
  assert.ok(
    rateLimited.infos[1] &&
      !rateLimited.infos[1].ok &&
      rateLimited.infos[1].retry === undefined,
  );

  const topLevel = await send(
    JSON.stringify({
      data: null,
      errors: [{ type: "FORBIDDEN", message: "no" }],
    }),
  );
  assert.ok(
    topLevel.infos.every((info) => !info.ok && /Forbidden/.test(info.error)),
  );

  for (const body of ["null", "[]", '"text"', '{"data":[1]}', "{}"]) {
    const result = await send(body);
    assert.equal(result.infos.length, 2, body);
    assert.ok(
      result.infos.every((info) => !info.ok),
      body,
    );
  }
});

test("errors group by what the user can act on", () => {
  assert.equal(errorGroup("Not found (deleted / private)"), "not-found");
  assert.equal(
    errorGroup("Forbidden (token cannot read this repository)"),
    "forbidden",
  );
  assert.equal(errorGroup("Rate-limited (retries exhausted)"), "rate-limited");
  assert.equal(errorGroup("Timeout"), "network");
  assert.equal(errorGroup("Cannot reach GitHub (boom)"), "network");
  assert.equal(errorGroup("Malformed API response"), "other");
});
