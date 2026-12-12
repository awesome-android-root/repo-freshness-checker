import assert from "node:assert/strict";
import { afterEach, test } from "bun:test";
import {
  classifyStatus,
  makeGitHubClient,
  parseTimestamp,
  rateLimitWait,
  RateLimitCoordinator,
} from "../src/core/github.ts";
import type { ResponseMeta } from "../src/core/types.ts";
import { meta } from "./helpers.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

/** Replace fetch for one test. `respond` receives the URL and request init. */
function stubFetch(
  respond: (url: string, init?: RequestInit) => Response | Promise<Response>,
): void {
  globalThis.fetch = Object.assign(
    async (input: string | URL | Request, init?: RequestInit) =>
      respond(String(input), init),
    { preconnect: () => {} },
  ) as typeof fetch;
}

const failing = (name: string): Error =>
  Object.assign(new Error(name), { name });

test("HTTP status and headers classify into the right retry policy", () => {
  assert.ok(parseTimestamp("2020-01-02T03:04:05Z"));
  assert.equal(parseTimestamp("2020-02-30T03:04:05Z"), null);
  const cases: Array<[number, ResponseMeta, string, string | undefined]> = [
    [401, meta(), "unauthorized", undefined],
    [404, meta(), "not_found", undefined],
    [429, meta(), "rate_limit", undefined],
    [403, meta({ rateLimitRemaining: "0" }), "rate_limit_primary", undefined],
    [403, meta({ retryAfter: "30" }), "rate_limit_secondary", undefined],
    [
      403,
      meta(),
      "rate_limit_secondary",
      "You have exceeded a secondary rate limit",
    ],
    // X-RateLimit-Reset alone is not a secondary rate limit.
    [403, meta({ rateLimitReset: "1700000000" }), "forbidden", undefined],
    [503, meta(), "server_error", undefined],
    [422, meta(), "other_error", undefined],
  ];
  for (const [status, headers, expected, message] of cases)
    assert.equal(
      classifyStatus(status, headers, message),
      expected,
      `${status}`,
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
    "secondary-limit waits grow with each attempt",
  );
});

test("one GraphQL request per batch maps every alias to its repository", async () => {
  const sent: Array<{ url: string; init: RequestInit | undefined }> = [];
  let response = new Response(
    JSON.stringify({
      data: {
        r0: {
          pushedAt: "2020-01-02T03:04:05Z",
          stargazerCount: 42,
          isArchived: true,
        },
        r1: null,
        r2: { pushedAt: null, stargazerCount: 0, isArchived: false },
      },
      errors: [
        { type: "NOT_FOUND", path: ["r1"], message: "Could not resolve" },
      ],
    }),
    { status: 200 },
  );
  stubFetch((url, init) => {
    sent.push({ url, init });
    return response;
  });

  const client = makeGitHubClient("token");
  const batch = await client.fetchBatch([
    { owner: "o", repo: "a" },
    { owner: "o", repo: "b" },
    { owner: "o", repo: "c" },
  ]);

  assert.equal(sent.length, 1, "one request for the whole batch");
  assert.equal(sent[0]?.url, "https://api.github.com/graphql");
  assert.equal(sent[0]?.init?.method, "POST");
  const query = (JSON.parse(String(sent[0]?.init?.body)) as { query: string })
    .query;
  for (const [alias, repo] of [
    ["r0", "a"],
    ["r1", "b"],
    ["r2", "c"],
  ] as const)
    assert.ok(
      query.includes(`${alias}: repository(`) && query.includes(`"${repo}"`),
    );

  const [first, second, third] = batch.infos;
  assert.ok(
    first?.ok &&
      first.archived &&
      first.stars === 42 &&
      first.pushedAt?.toISOString() === "2020-01-02T03:04:05.000Z",
  );
  // A repository missing from the response keeps its own reason, in place.
  assert.ok(
    second !== undefined && !second.ok && /deleted|private/.test(second.error),
  );
  assert.ok(third?.ok && third.stars === 0 && third.pushedAt === null);

  // A 200 whose body is not JSON is a per-repository error, never a throw.
  response = new Response("not json", { status: 200 });
  const malformed = await client.fetchBatch([{ owner: "o", repo: "a" }]);
  assert.ok(malformed.infos[0] !== undefined && !malformed.infos[0].ok);
});

test("a failed request fails the whole batch with one classified reason", async () => {
  const failWith = async (
    respond: () => Response | Error,
    signal?: AbortSignal,
  ) => {
    stubFetch(() => {
      const value = respond();
      if (value instanceof Error) throw value;
      return value;
    });
    const result = await makeGitHubClient("token").fetchBatch(
      [
        { owner: "o", repo: "a" },
        { owner: "o", repo: "b" },
      ],
      signal,
    );
    assert.ok(result.infos.every((info) => info === result.infos[0]));
    const info = result.infos[0];
    return info !== undefined && !info.ok ? info : undefined;
  };

  assert.match(
    (await failWith(() => new Response("", { status: 404 })))?.error ?? "",
    /deleted/,
  );
  // Not retryable: bad credentials, and a 403 that is not a rate limit.
  assert.equal(
    (await failWith(() => new Response("", { status: 401 })))?.retry,
    undefined,
  );
  assert.equal(
    (
      await failWith(
        () =>
          new Response("f", {
            status: 403,
            headers: { "X-RateLimit-Reset": "1700000000" },
          }),
      )
    )?.retry,
    undefined,
  );
  // Retryable, each with its own kind.
  assert.equal(
    (
      await failWith(
        () =>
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
    (await failWith(() => new Response("", { status: 429 })))?.retry?.kind,
    "rate-limit",
  );
  assert.deepEqual(
    (await failWith(() => new Response("", { status: 503 })))?.retry,
    { kind: "transient" },
  );
  // Timeouts are transient; a cancelled request is neither an error nor retried.
  const timedOut = await failWith(() => failing("TimeoutError"));
  assert.ok(
    timedOut &&
      timedOut.error === "Timeout" &&
      timedOut.retry?.kind === "transient",
  );
  const aborted = new AbortController();
  aborted.abort();
  const cancelled = await failWith(() => failing("AbortError"), aborted.signal);
  assert.ok(
    cancelled &&
      cancelled.error === "Cancelled" &&
      cancelled.retry === undefined,
  );
});

test("token checks report scopes and reject bad tokens without a request", async () => {
  const anonymous = await makeGitHubClient("").checkToken("");
  assert.ok(!anonymous.ok && anonymous.limit === 60);

  stubFetch(
    () =>
      new Response(JSON.stringify({ login: "octocat" }), {
        status: 200,
        headers: {
          "X-RateLimit-Limit": "5000",
          "X-RateLimit-Remaining": "4999",
        },
      }),
  );
  const valid = await makeGitHubClient("t").checkToken("t");
  assert.ok(valid.ok && valid.login === "octocat" && valid.remaining === 4999);

  stubFetch(() => new Response("", { status: 401 }));
  assert.ok(!(await makeGitHubClient("bad").checkToken("bad")).ok);
});

/** Whether the coordinator waits after the given quota reports arrive in order. */
async function sleptAfter(
  replies: Array<[remaining: string, reset: string]>,
): Promise<boolean> {
  let slept = false;
  const coordinator = new RateLimitCoordinator(
    null,
    async () => {
      slept = true;
    },
    () => 0,
  );
  for (const [remaining, reset] of replies)
    coordinator.noteResponse(
      meta({ rateLimitRemaining: remaining, rateLimitReset: reset }),
    );
  await coordinator.waitUntilReset(null);
  return slept;
}

test("out-of-order responses cannot raise the observed quota", async () => {
  // A late, higher reading from the same window must not undo exhaustion.
  assert.equal(
    await sleptAfter([
      ["0", "1000"],
      ["455", "1000"],
    ]),
    true,
  );
  // A later reset starts a new window, whose quota is taken as reported.
  assert.equal(
    await sleptAfter([
      ["0", "1000"],
      ["5", "2000"],
    ]),
    false,
  );
  // An older reset is a stale response and is ignored.
  assert.equal(
    await sleptAfter([
      ["0", "2000"],
      ["5", "1000"],
    ]),
    true,
  );
});

test("GraphQL errors map to the retry policy and never throw", async () => {
  const send = (body: string) => {
    stubFetch(() => new Response(body, { status: 200 }));
    return makeGitHubClient("token").fetchBatch([
      { owner: "o", repo: "a" },
      { owner: "o", repo: "b" },
    ]);
  };

  const limited = await send(
    JSON.stringify({
      data: { r0: null, r1: null },
      errors: [{ type: "RATE_LIMITED", path: ["r0"], message: "limit" }],
    }),
  );
  assert.deepEqual(
    limited.infos[0] && !limited.infos[0].ok && limited.infos[0].retry,
    { kind: "rate-limit", limit: "rate_limit" },
  );
  // An alias with no error and no data is malformed, not retryable.
  assert.ok(
    limited.infos[1] &&
      !limited.infos[1].ok &&
      limited.infos[1].retry === undefined,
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
