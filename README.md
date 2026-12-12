# rfc - repo freshness checker

Checks the GitHub repositories referenced in Markdown files for their **last-push
freshness** (`pushed_at`) and reports freshness buckets, a health score and star
totals. Two interfaces share one engine:

| Interface       | Entry point | Output                                        |
| --------------- | ----------- | --------------------------------------------- |
| **Native CLI**  | `dist/rfc`  | Markdown + standalone HTML report files       |
| **Browser app** | `dist/web`  | the same reports, downloaded from the browser |

Both use the same extraction, GitHub client, processing engine, classification
and report renderers from `src/`. Nothing is cached between runs: a fresh scan
always performs fresh checks. The CLI has zero runtime dependencies; the browser
app has no backend at all.

## Browser app

A static single-page app (Preact 11 + Vite, built to `dist/web`) that runs
entirely on your device. It reuses the CLI's processing engine, so retries,
rate-limit coordination, cancellation and report rendering behave identically.

Workflow: **Import → Preview → Scan → Results**

- **Import** multiple Markdown files, drag and drop files, or choose a folder.
  Folder picking uses `showDirectoryPicker()` where available and falls back to
  the Chromium directory input, then to plain multiple-file selection. Hidden
  files and directories are skipped, and files are read in deterministic
  relative-path order with `File.text()`. Markdown never leaves the device.
- **Preview** the loaded file count, unique repositories, GitHub links, source
  files and every import warning _before_ any request is made.
- **Scan** with an optional GitHub personal access token and a worker count
  (1–50, default 15). The token is validated with the existing `checkToken()`
  and the returned limit/remaining/reset values are displayed.
- **Monitor** real progress from `processRepos()`: checked/total, percentage,
  rate, elapsed, ETA, retry and rate-limit messages. **Cancel scan** aborts via
  `AbortController` and keeps every completed result; unprocessed repositories
  stay counted and the partial run is labelled as incomplete.
- **Results**: summary from the shared `summarize()` (discovered, reachable,
  unreachable, unprocessed, freshness distribution, health label and score), a
  sortable/searchable/filterable table (repository, last push, age, stars,
  status, source files), row selection with a detail panel, copy-link actions,
  and a separate unreachable section showing each real error message.
- **Download** the Markdown report, the standalone HTML report, or both, using
  the same pure renderers as the CLI.

### Local development

```bash
bun install
bun run web:dev        # Vite dev server on http://localhost:5173
bun run web:typecheck  # strict typecheck with DOM + JSX libs (tsconfig.web.json)
bun run web:build      # static production build -> dist/web
bun run web:preview    # serve dist/web locally
```

### Static deployment

`dist/web` is plain static files; host it anywhere (GitHub Pages, Cloudflare
Pages, Netlify, S3, nginx). The base path is configurable, so the app works from
a domain root or a subpath:

```bash
bun run web:build                              # base "/"
RFC_WEB_BASE=/repo-freshness-checker/ bun run web:build   # GitHub Pages subpath
```

`.github/workflows/pages.yml` builds with the repository subpath and deploys to
GitHub Pages when run manually — Pages must be enabled under
_Settings → Pages → Source: GitHub Actions_ first. The repository does not
publish a hosted URL; you deploy your own copy.

### GitHub authentication and rate limits

Public repositories need **no token and no scopes**. Unauthenticated requests are
limited per IP (roughly 60/hour); a token raises this to 5,000/hour for a
personal account. The app shows the limit, remaining count and reset time that
GitHub actually returns — it does not hardcode quotas. Requests go directly from
the browser to `api.github.com` with a pinned `X-GitHub-Api-Version`
(`2022-11-28`) header; GitHub's REST API allows these CORS requests, including
the `Authorization` header. Browsers control the `User-Agent` header themselves,
so the app does not attempt to set it (the CLI still does).

### Token handling

- Held in Preact component state only — never in `localStorage`, IndexedDB, cookies, URLs or
  query parameters, and never sent to any server other than `api.github.com`.
- Never logged, never included in reports. An explicit **Clear** button removes
  it, and it is masked by default with an optional reveal toggle.
- Nothing is persisted across reloads.
- An in-memory token is not protected from other JavaScript running in the same
  origin. If that matters to you, use a fine-grained, read-only token and a
  dedicated browser profile, or use the CLI instead.

### Browser vs CLI

|                | Browser app                                                                   | CLI (`rfc`)                                                 |
| -------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Input          | `File` objects, folder picker                                                 | filesystem paths and directories                            |
| Token storage  | memory only, per tab                                                          | `~/.repo-freshness-checker/token` (0600) or `$GITHUB_TOKEN` |
| Output         | Blob downloads                                                                | atomic writes to disk                                       |
| Worker default | 15 (adjustable 1–50)                                                          | 15 (`--workers`)                                            |
| Same engine    | extraction, GitHub client, `processRepos()`, classification, report renderers | identical                                                   |
| Caching        | none                                                                          | none                                                        |

A direct folder drop is not possible in browsers (they expose no recursive
directory entry), so drag and drop accepts files only; use **Choose folder** for
directory trees.

## CLI

### Install (Linux)

Build from source (build-time deps only: Bun, clang, git —
EndeavourOS/Arch shown):

```bash
sudo pacman -S --needed bun clang git
git clone https://github.com/awesome-android-root/repo-freshness-checker
cd repo-freshness-checker
bun install
bun test            # verify
bun run build       # native release binary -> dist/rfc
```

**Global install (all users)** - puts `rfc` on the system path:

```bash
sudo install -Dm755 dist/rfc /usr/local/bin/rfc
rfc --version
```

**Per-user install** (no sudo):

```bash
install -Dm755 dist/rfc "$HOME/.local/bin/rfc"
fish_add_path ~/.local/bin    # fish; bash/zsh: export PATH="$HOME/.local/bin:$PATH"
```

The binary is x86_64 Linux/glibc and fully standalone - no Bun, Node or Python
needed at run time.

Release CI (`.github/workflows/release-native.yml`) runs `typecheck`,
`format:check` and the test suite, then builds and publishes `rfc-linux-x86_64`
with `SHA256SUMS`. It is **not** triggered by pushes: it runs only on manual
`workflow_dispatch` (Actions → _Release native binary_ → _Run workflow_), so a
release is always an explicit action.

### Use

```bash
rfc /home/apps-and-modules/ --md
rfc /home/apps-and-modules/ --html
rfc /home/apps-and-modules/ --both
```

| Command             | Output                  |
| ------------------- | ----------------------- |
| `rfc /path/ --md`   | `freshness_report.md`   |
| `rfc /path/ --html` | `freshness_report.html` |
| `rfc /path/ --both` | both reports            |

Markdown is the default when no format flag is given. Inputs may mix any number
of files and directories; directories are scanned recursively for `.md` files
(hidden files and folders are skipped) and duplicate repositories are checked
once.

A repository is recognized only where a real `https://github.com/owner/repo`
URL appears (as a Markdown link target or written out in full); bare
`owner/repo` text without a URL is **not** resolved. Trailing punctuation,
`.git` suffixes, `www.github.com` and `http(s)` all normalise to the same
repository; GitHub website routes such as `github.com/settings` are rejected.

```
rfc <file-or-dir>... [--md | --html | --both] [options]

-o, --output <path>    Report base path (default: freshness_report)
-w, --workers <count>  Concurrent API workers (default: 15, max 50)
-t, --token <token>    GitHub token (saved token, then $GITHUB_TOKEN)
    --save-token       Validate and save the supplied token
```

Exit codes: `0` ok, `1` every check failed, `2` usage/token error,
`130` interrupted with Ctrl-C (a partial report is still written).

## Token (CLI)

Public repositories need **no scopes**. Unauthenticated requests are capped at
60/hour, so a token is worth having for anything beyond a handful of repos.

```bash
export GITHUB_TOKEN=<token>            # environment
rfc list.md --md -t <token>            # per-invocation
rfc list.md --md -t <token> --save-token   # validate and store
```

Tokens are stored at `~/.repo-freshness-checker/token` with `0600` permissions
via atomic rename, only after GitHub has confirmed them, and never logged.

## Freshness classification

| Status   | Last push age                |
| -------- | ---------------------------- |
| Active   | < 1 yr                       |
| Aging    | 1-3 yrs                      |
| Old      | 3-5 yrs                      |
| Stale    | 5+ yrs                       |
| Archived | archived on GitHub           |
| Unknown  | reachable but no `pushed_at` |

Health score = share of live repos (reachable, not archived/unknown) pushed
within the last year: Excellent >= 90%, Fair >= 70%, Poor >= 40%, Critical below.

## HTML report

Standalone, dependency-free, works from `file://`: sortable columns, live
search, status filter, copy-links button. All data is rendered via
`textContent` (never `innerHTML`) so hostile repository names cannot inject
markup; an incomplete run shows a cancellation banner with unprocessed counts.
The browser app downloads exactly this file.

## Development

```bash
bun run typecheck      # strict TypeScript, native/CLI graph
bun run web:typecheck  # strict TypeScript, browser graph (DOM + JSX)
bun test               # 15 mocked tests - no network
bun run format:check
bun run coverage:native # scriptc static-coverage report
bun run bench           # in-process benchmarks
```

The release build compiles with scriptc's `--strict` mode and uses no Node
islands. Because it compiles to native code, a few constructs are avoided on
purpose: shared structural callback types and closures over union types stay
inline with concrete annotations. Untyped values (`unknown`, including
`JSON.parse` output) also force a function into scriptc's slower dynamic tier,
so API payloads stay named interfaces with `typeof` guards rather than `as
unknown` narrowing. The `fetch()` response object is the only remaining
runtime-typed boundary and carries a `// scriptc-allow SC6107` comment with its
reason; everything else is statically compiled.

TypeScript runs from the 7.1 line (`7.1.1-rc`). Its own native compiler checks
both graphs in about 0.2 s; `--checkers` and `--singleThreaded` make no
measurable difference at this project size, so neither is configured.

Layout:

- `src/core` - shared business logic: extraction (pure parsing + dedupe),
  GitHub client, processing, classification, formatting, time.
- `src/cli` - entry point, argument parsing, Node input handling (`files.ts`)
  and Node config paths (`config.ts`).
- `src/storage` - CLI-only atomic writes and the token store.
- `src/reports` - pure renderers (`markdown.ts`, `html.ts`, `render.ts`) and the
  CLI-only writer (`files.ts`).
- `web` - Vite application (8 files): `App.tsx` (shell and state), `Steps.tsx`
  (import, preview, scan, results), `Table.tsx` (sortable table + detail),
  `ui.tsx` (design primitives and repository facts), `model.ts` (File API
  import, preview, downloads, formatting), `useScan.ts` (the scan state machine
  and engine wiring), `styles.css` (design tokens), `main.tsx`.
- `tsconfig.json` (native) and `tsconfig.web.json` (browser) are separate; the
  browser graph imports no `node:*` module and no filesystem API.

## Native build

`bun run build` uses scriptc's `--strict` mode to produce one standalone
executable at `dist/rfc`. It requires a C toolchain (`clang`; a
`SCRIPTC_LINKER` override is supported). The strict build reports one
documented `SC6107` warning for the `fetch()` response boundary.

`bun run web:build` writes only to `dist/web` (with Vite cleaning that directory
alone), so the native executable at `dist/rfc` survives a web build.
