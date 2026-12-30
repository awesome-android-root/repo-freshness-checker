# Repo Freshness Checker

Check when GitHub repositories linked in your Markdown files were last updated. The app runs in your browser. Files stay on your device; GitHub API calls go only to `api.github.com`.

**Import → Preview → Scan → Results**

Select or drop `.md` files, remove any you don't want to scan, then start. With a token, scans batch GitHub GraphQL requests; without one, they use REST. Progress shows retries and rate limits. Cancelling keeps completed results. Results include filters, search, a detail view and Markdown/HTML downloads. Large lists display 100 rows at a time; search, copy and exports still cover all filtered rows. The last scan survives a refresh in this tab. **Scan again** rechecks the same repositories.

## Develop

Requires Bun 1.5 and Node 26. TypeScript checks target ES2026; the browser build targets ES2025 for compatibility. Avoid ES2026 runtime APIs in shared browser code unless supported by target browsers or polyfilled.

```bash
bun install
bun run web:dev        # http://localhost:5173
bun test
bun run node:smoke     # Node 26 runs the erasable TypeScript core
bun run typecheck      # Bun checker: core, tests and web
bun run lint
bun run format:check
bun run web:build      # dist/web
bun run web:preview
```

For a trusted proxy hostname, set `RFC_ALLOWED_HOSTS=host.example` (comma-separated for several). Localhost works without it. Builds omit source maps; set `RFC_WEB_SOURCEMAP=1` to create hidden maps for private debugging. Don't publish those maps.

## Interface

The app uses system fonts and Lucide icons. UI tokens in `web/src/styles.css` define the light/dark palettes, 4–24 px spacing steps, 8 px panel radius and type scale. Panels share 16 px body padding; controls have consistent borders and at least 44 px touch targets. On phones, results sort with a select and repository details open beside the selected card; desktop sorting stays in the table headers.

## Scanning and tokens

- A token enables GraphQL batches of up to 50 repositories, with up to five requests in flight. Missing repositories are reported individually.
- Without a token, each repository gets one REST request. GitHub typically limits anonymous requests to about 60 per hour per IP.
- Retries respect `Retry-After` and GitHub rate-limit headers. Nothing is cached between scans.
- Public repositories need no token. To use one, open **Sign in**, add a fine-grained read-only GitHub token, and check the limit shown by GitHub. Signing out removes it.
- Tokens live only in this tab's `sessionStorage` (not URLs, cookies or persistent storage) and are sent only to `api.github.com`. They survive refreshes but are cleared when the tab closes. Other scripts on the same origin can access them; use a dedicated browser profile if needed.

## Offline and deployment

The production build includes a manifest and service worker. After the first visit, the app shell opens offline; scans still need GitHub. GitHub responses and cross-origin requests are never cached. Each build gets a new content-hashed cache. Updates wait for open tabs to close so scans aren't interrupted. Development builds don't register the worker.

`dist/web` can be hosted anywhere. For a subpath:

```bash
RFC_WEB_BASE=/repo-freshness-checker/ bun run web:build
```

CI installs from `bun.lock`, typechecks, lints, checks formatting, tests, runs the Node 26 smoke test and builds. It reads Bun's version from `package.json` and uses the latest Node 26.x. Only pushes to `main` deploy to Cloudflare Pages. Set `CLOUDFLARE_API_TOKEN` (Pages: Edit) and `CLOUDFLARE_ACCOUNT_ID` as secrets, and create the Pages project `repo-freshness-checker`. Cloudflare serves at `/`; this repository publishes no hosted URL.

## Layout

- `src/core`: extraction, GitHub requests, scanning and classification.
- `src/reports`: Markdown and HTML renderers.
- `web`: Preact UI, offline worker and session restore.
- `tests`: Bun tests and Node smoke test.
