# rfc - repo freshness checker

A static single-page app (Preact 11 + Vite) that checks how recently GitHub
repositories were pushed. It runs entirely in your browser: Markdown files never
leave your device, and the only network calls go to `api.github.com`.

Workflow: **Import → Preview → Scan → Results**

- **Import** by selecting several `.md` files at once or dragging them in.
  Files are imported immediately; anything that is not `.md` is skipped with a
  warning.
- **Files** lists every imported file. Remove one with its button, or select
  several and remove them together, before any request is made.
- **Scan** from the panel under the file list: the repository count, the
  request size (default 8, 1–50), and one button. Repositories are checked in
  batches; see [How scanning works](#how-scanning-works).
- **Monitor** progress, retries and rate limits. **Cancel** keeps every
  completed result and labels the run as incomplete.
- **Results**: summary, sortable/searchable/filterable table, detail panel, and
  an unreachable section with each real error. Large scans initially render 100
  rows at a time; **Show next** reveals more without limiting search, copy or
  report exports. Results stay on the page beside the scan, and the last
  finished run is restored for the tab's session, so a refresh does not throw
  away a long scan.
- **Scan again** re-runs the same repositories in place; **Edit files** brings
  the import, file list and scan panel back.
- **Download** the Markdown and/or standalone HTML report.

## Development

```bash
bun install
bun run web:dev        # Vite dev server on http://localhost:5173
bun test               # unit tests
bun run node:smoke     # Node 26 runs the erasable TypeScript core directly
bun run typecheck      # Bun 1.5 checker (TypeScript 7.1): core/tests and web
bun run lint           # Bun 1.5 built-in linter
bun run format:check   # Bun's built-in formatter
bun run web:build      # static production build -> dist/web
bun run web:preview    # serve dist/web locally
```

For a proxied dev/preview hostname, set `RFC_ALLOWED_HOSTS=your.trusted.host`
(or a comma-separated list). Vite accepts localhost by default. Production builds
do not ship source maps; set `RFC_WEB_SOURCEMAP=1` to emit hidden maps for
private debugging, and avoid publishing those files.

## How scanning works

- **With a token** the app sends GraphQL queries. Each query asks for up to
  `batch` repositories as aliases (`r0: repository(...)`), and up to 5 queries
  run at once. Measured on 40 repositories: 0.9 s, versus about 2.4 s for one
  REST request per repository at a similar concurrency. A repository that does
  not exist comes back as a per-repository `NOT_FOUND` error, not a failed
  batch.
- **Without a token** GraphQL is unavailable (GitHub requires authentication for
  it), so the app sends one REST request per repository and uses a batch size
  of 1. Anonymous access is limited to roughly 60 requests per hour per IP.
- Nothing is cached between scans. Retries use `Retry-After`, and
  `X-RateLimit-*` headers coordinate waiting across in-flight requests.

## Signing in with a GitHub token

There is no account system and no OAuth redirect: the app is static, so a
GitHub token _is_ the sign-in. The account control in the header shows who the
token belongs to (GitHub's `/user` login) and opens a menu with the form.

- **Signed out**, it reads _Sign in_; opening the menu offers a token field and
  two links to create one on GitHub (fine-grained or classic, read-only, no
  scopes needed for public repositories).
- **Signed in**, the header shows the login; the menu can replace the token or
  **sign out**, which removes it from the field and from storage.
- Public repositories need no token and no scopes. A token raises the limit to
  5,000 requests/hour (GraphQL requires one). The menu shows the limit,
  remaining count and reset time that GitHub returns; no quota is hardcoded.
- Kept in `sessionStorage` for the tab's session only: it survives a refresh
  and is cleared when the tab closes. Never in `localStorage`, IndexedDB,
  cookies or URLs, and never sent anywhere except `api.github.com`. Signing out
  removes it.
- A token is visible to other JavaScript running in the same origin. Use a
  fine-grained, read-only token and a dedicated browser profile if that matters.

## Install and offline use

The production build is an installable app. It ships a web manifest, an SVG
icon with PNG fallbacks (including a maskable icon and an Apple touch icon), and
a service worker (`sw.js`) that caches the app shell and every static file it
loads. After the first visit the app opens with no network.

- A scan still needs a connection to GitHub, and the app says so when offline.
- GitHub API responses and cross-origin requests are never cached, so no
  repository data or token-bearing request is stored.
- Each build gets its own cache, named from a hash of its contents. The old
  cache is removed once the new worker takes over. The new worker waits until
  open tabs are closed, so a running scan is never interrupted.
- The service worker is registered only in production builds, never in
  `bun run web:dev`.

## Static deployment

`dist/web` is plain static files; host it anywhere. The base path is
configurable:

```bash
bun run web:build                                        # base "/"
RFC_WEB_BASE=/repo-freshness-checker/ bun run web:build  # subpath hosting
```

`.github/workflows/deploy.yml` runs on every push and pull request: it installs
with `bun install --frozen-lockfile`, typechecks, lints, checks formatting,
runs the tests and a Node 26 native-TypeScript smoke test, and builds.
Pushes to `main` also deploy `dist/web` to Cloudflare Pages with Wrangler, on
Node 26. CI reads the Bun version from `package.json` and uses the latest Node 26.x.
Caching covers Bun downloads (keyed on version and `bun.lock`) and the
Wrangler npm cache; dependencies are freshly installed from the frozen lockfile. To enable deployment, set:

- secret `CLOUDFLARE_API_TOKEN`: an API token with the _Cloudflare Pages: Edit_
  permission,
- secret `CLOUDFLARE_ACCOUNT_ID`: your account ID,
- variable `CLOUDFLARE_PAGES_PROJECT`: the name of an existing Pages project.

Cloudflare Pages serves from the root, so the build uses the default base `/`.
The repository publishes no hosted URL; you deploy your own copy.

## Project layout

- `src/core` - extraction, GitHub client (GraphQL + REST), processing,
  classification, formatting, time. Pure TypeScript, no runtime dependencies.
- `src/reports` - Markdown and HTML renderers (pure functions).
- `src/constants.ts` - shared configuration.
- `web/` - Preact UI: header account menu, scan panel, results table,
  `useScan` lifecycle hook, file import, and the session-restored last run.
- `tests/` - `bun test` suites for the engine and renderers.
