# Aperire Extensions

Standalone source extension repository for **Aperire** (`apiVersion: 1`), built with TypeScript and bundled into single-file IIFE scripts with SHA-256 integrity verification.

## Add This Repository in Aperire

Open **Settings → Book Management → Extensions → Repositories** in Aperire and add either published `manifest.json` URL (for forks, replace `sayakaho/aperire-extensions` with your own repository):

- **GitHub Pages (recommended)**:
  `https://sayakaho.github.io/aperire-extensions/manifest.json`
- **Raw `dist` branch**:
  `https://raw.githubusercontent.com/sayakaho/aperire-extensions/dist/manifest.json`

## Included Sources

| Source | ID | Language | Domains |
| :--- | :--- | :--- | :--- |
| カクヨム (Kakuyomu) | `jp.kakuyomu` | `ja` | `kakuyomu.jp` |

## Repository Structure

```text
.
├── sdk/src/index.ts            # Aperire Extension SDK (apiVersion: 1)
├── sources/                    # Production source extensions (bundled into dist/)
│   └── kakuyomu/
│       ├── manifest.json
│       └── src/
├── templates/source-template/  # Starter template for new extensions
├── scripts/create-source.ts    # CLI scaffolder (`bun run new`)
├── build.ts                    # Manifest validator, IIFE bundler & Pages index generator
└── .github/workflows/          # CI verification and automated dist/Pages publishing
```

## Local Development

Requires [Bun](https://bun.sh/).

```bash
bun install
bun run typecheck   # TypeScript type-check across sdk, sources, templates, scripts & build
bun test            # Run all unit tests
bun run build       # Bundle sources/* -> dist/<id>.js, dist/manifest.json, dist/index.html
```

## Creating a New Source

Scaffold a new extension under `sources/<folder-slug>/` from `templates/source-template/`:

```bash
bun run new my-novel-site \
  --id=com.mynovelsite \
  --name="My Novel Site" \
  --domain=mynovelsite.com \
  --lang=en
```

Then:
1. Update `sources/<folder-slug>/manifest.json` if additional domains or metadata are needed.
2. Implement selectors and URL routing in `sources/<folder-slug>/src/index.ts` and `parser.ts`.
3. Add realistic HTML fixtures in `sources/<folder-slug>/src/index.test.ts`.
4. Verify locally with `bun run typecheck && bun test && bun run build`.

## Protocol & Security Sandbox

Each extension runs inside Aperire's isolated **QuickJS** runtime and exports a plugin registered via `defineExtension(...)` from `sdk/src/index.ts`:

- **Core methods**: `matchUrl`, `getCapabilities`, `getFeed`, `search`, `getAuthor`, `getWorkDetail`, `getToc`, `getChapterContent`.
- **Optional methods**: `getFilterOptions`, `checkAuthStatus`, `getUserCollection`.
- **Host Bridge (`host`)**:
  - `host.fetch`: enforces manifest `domains` allowlist on both the initial URL and the final redirect host, with per-host rate limiting and `429 Retry-After` backoff.
  - `host.htmlSelectFirst` / `host.htmlSelectAll`: DOM querying backed by Jsoup on the host.
  - `host.htmlCleanChapter`: mandatory Jsoup sanitizer that strips scripts, event handlers, and unsafe inline styles while preserving semantic markup (such as `<ruby>`).
  - `host.storageGet` / `host.storageSet`: extension-scoped key-value storage.
- **Session & Asset Isolation**:
  - Optional WebView login cookies are scoped per `extensionId` and encrypted at rest using Android Keystore (`AES-GCM`).
  - Cover and chapter images are fetched without cookies over HTTPS, rejecting private/local hosts and IPv4 literals.
  - Extension bundles are verified against the SHA-256 digest in `manifest.json` before loading.

## CI & Automated Publishing

- **CI (`.github/workflows/ci.yml`)**: Runs `bun install --frozen-lockfile`, `bun run typecheck`, `bun test`, and `bun run build` on every push to `main` and pull request.
- **Publish (`.github/workflows/publish.yml`)**: On pushes to `main` (or manual dispatch), builds `dist/` and publishes to:
  1. The orphan `dist` branch (`manifest.json`, `<id>.js`, `index.html`).
  2. GitHub Pages (enable **Settings → Pages → Source: GitHub Actions** to activate the Pages URL).

## License

[MIT](LICENSE)
