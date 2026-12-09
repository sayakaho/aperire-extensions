import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { EXTENSION_API_VERSION, type ExtensionManifest } from "./sdk/src/index";

export interface BundledExtensionEntry extends ExtensionManifest {
  entry: string;
  sha256: string;
  sizeBytes: number;
}

export interface RepositoryManifest {
  schemaVersion: number;
  repositoryName: string;
  extensions: BundledExtensionEntry[];
}

export interface BuildOptions {
  rootDir?: string;
  sourcesDir?: string;
  outDir?: string;
  repositoryName?: string;
}

const DEFAULT_REPOSITORY_NAME = "Aperire Extensions";
const EXTENSION_ID_PATTERN = /^[a-z0-9]+(?:\.[a-z0-9-]+)+$/;
const SEMVER_PATTERN = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const LANG_PATTERN = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;
const DOMAIN_PATTERN = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const ICON_DATA_URI_PATTERN = /^data:image\/(?:png|webp|jpeg);base64,[A-Za-z0-9+/=]+$/;
const MAX_ICON_BYTES = 64 * 1024;

function parseArgValue(flag: string): string | undefined {
  const prefix = `${flag}=`;
  for (let i = 2; i < process.argv.length; i++) {
    const arg = process.argv[i];
    if (arg.startsWith(prefix)) {
      return arg.slice(prefix.length);
    }
    if (arg === flag && i + 1 < process.argv.length) {
      return process.argv[i + 1];
    }
  }
  return undefined;
}

export function validateManifest(raw: unknown, sourceLabel: string): ExtensionManifest {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error(`${sourceLabel}: manifest.json must be a JSON object`);
  }
  const obj = raw as Record<string, unknown>;

  const id = typeof obj.id === "string" ? obj.id.trim() : "";
  if (!EXTENSION_ID_PATTERN.test(id)) {
    throw new Error(`${sourceLabel}: invalid manifest.id "${String(obj.id ?? "")}" (expected reverse-domain format like "com.example.source")`);
  }

  const name = typeof obj.name === "string" ? obj.name.trim() : "";
  if (!name) {
    throw new Error(`${sourceLabel}: manifest.name must be a non-empty string`);
  }

  const version = typeof obj.version === "string" ? obj.version.trim() : "";
  if (!SEMVER_PATTERN.test(version)) {
    throw new Error(`${sourceLabel}: invalid manifest.version "${String(obj.version ?? "")}" (expected semver like "1.0.0")`);
  }

  if (typeof obj.apiVersion !== "number" || !Number.isInteger(obj.apiVersion) || obj.apiVersion !== EXTENSION_API_VERSION) {
    throw new Error(`${sourceLabel}: manifest.apiVersion must equal ${EXTENSION_API_VERSION} (got ${String(obj.apiVersion)})`);
  }

  const lang = typeof obj.lang === "string" ? obj.lang.trim() : "";
  if (!LANG_PATTERN.test(lang)) {
    throw new Error(`${sourceLabel}: invalid manifest.lang "${String(obj.lang ?? "")}"`);
  }

  if (!Array.isArray(obj.domains) || obj.domains.length === 0) {
    throw new Error(`${sourceLabel}: manifest.domains must be a non-empty string array`);
  }
  const domains: string[] = [];
  for (const item of obj.domains) {
    const domain = typeof item === "string" ? item.trim().toLowerCase() : "";
    if (!DOMAIN_PATTERN.test(domain)) {
      throw new Error(`${sourceLabel}: invalid domain "${String(item)}" in manifest.domains`);
    }
    if (!domains.includes(domain)) {
      domains.push(domain);
    }
  }

  if (typeof obj.description !== "string") {
    throw new Error(`${sourceLabel}: manifest.description must be a string`);
  }
  const description = obj.description.trim();

  let homepageUrl: string | undefined;
  if (obj.homepageUrl !== undefined && obj.homepageUrl !== null && obj.homepageUrl !== "") {
    if (typeof obj.homepageUrl !== "string") {
      throw new Error(`${sourceLabel}: manifest.homepageUrl must be a string`);
    }
    let parsed: URL;
    try {
      parsed = new URL(obj.homepageUrl);
    } catch {
      throw new Error(`${sourceLabel}: invalid manifest.homepageUrl "${obj.homepageUrl}"`);
    }
    if (parsed.protocol !== "https:") {
      throw new Error(`${sourceLabel}: manifest.homepageUrl must use https:// (got "${obj.homepageUrl}")`);
    }
    homepageUrl = obj.homepageUrl;
  }

  let icon: string | undefined;
  if (obj.icon !== undefined && obj.icon !== null && obj.icon !== "") {
    if (typeof obj.icon !== "string") {
      throw new Error(`${sourceLabel}: manifest.icon must be a string`);
    }
    const trimmedIcon = obj.icon.trim();
    if (trimmedIcon.startsWith("data:")) {
      if (!ICON_DATA_URI_PATTERN.test(trimmedIcon)) {
        throw new Error(`${sourceLabel}: manifest.icon must be a base64 png/webp/jpeg data URI`);
      }
    } else if (trimmedIcon.includes("://") || trimmedIcon.startsWith("/") || trimmedIcon.includes("..")) {
      throw new Error(`${sourceLabel}: manifest.icon must be a relative file path inside source directory or a base64 data URI`);
    }
    icon = trimmedIcon;
  }

  return {
    id,
    name,
    version,
    apiVersion: obj.apiVersion,
    lang,
    domains,
    description,
    ...(homepageUrl ? { homepageUrl } : {}),
    ...(icon ? { icon } : {}),
  };
}

async function discoverSourceDirs(sourcesDir: string): Promise<string[]> {
  const entries = await readdir(sourcesDir, { withFileTypes: true });
  const dirs: string[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith("_") || entry.name.startsWith(".")) continue;
    const candidateDir = join(sourcesDir, entry.name);
    const manifestPath = join(candidateDir, "manifest.json");
    try {
      await stat(manifestPath);
    } catch {
      continue;
    }
    const entryPath = join(candidateDir, "src", "index.ts");
    try {
      await stat(entryPath);
    } catch {
      throw new Error(`sources/${entry.name}: found manifest.json but missing src/index.ts`);
    }
    dirs.push(candidateDir);
  }
  dirs.sort();
  return dirs;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function renderLandingPage(manifest: RepositoryManifest): string {
  const rows = manifest.extensions
    .map((ext) => {
      const nameHtml = ext.homepageUrl
        ? `<a href="${escapeHtml(ext.homepageUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(ext.name)}</a>`
        : escapeHtml(ext.name);
      const descHtml = ext.description
        ? `<div class="desc">${escapeHtml(ext.description)}</div>`
        : "";
      const domainsHtml = ext.domains
        .map((d) => `<span class="chip">${escapeHtml(d)}</span>`)
        .join(" ");
      return `        <tr>
          <td><div class="name">${nameHtml}</div>${descHtml}</td>
          <td><code>${escapeHtml(ext.id)}</code></td>
          <td><code>v${escapeHtml(ext.version)}</code></td>
          <td><span class="badge">${escapeHtml(ext.lang)}</span></td>
          <td>${domainsHtml}</td>
          <td>${escapeHtml(formatBytes(ext.sizeBytes))}</td>
          <td><code title="${escapeHtml(ext.sha256)}">${escapeHtml(ext.sha256.slice(0, 12))}</code></td>
        </tr>`;
    })
    .join("\n");

  const title = escapeHtml(manifest.repositoryName);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title}</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: #f8fafc;
      --surface: #ffffff;
      --border: #e2e8f0;
      --text: #0f172a;
      --muted: #475569;
      --accent: #2563eb;
      --accent-hover: #1d4ed8;
      --chip-bg: #f1f5f9;
      --code-bg: #f1f5f9;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #0b1120;
        --surface: #111827;
        --border: #1f2937;
        --text: #f8fafc;
        --muted: #94a3b8;
        --accent: #60a5fa;
        --accent-hover: #3b82f6;
        --chip-bg: #1e293b;
        --code-bg: #1e293b;
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.55;
      padding: 2.5rem 1.25rem;
    }
    main { max-width: 1024px; margin: 0 auto; }
    h1 { margin: 0 0 0.4rem; font-size: 1.85rem; letter-spacing: -0.02em; }
    .subtitle { margin: 0 0 1.75rem; color: var(--muted); }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 1.25rem;
      margin-bottom: 1.5rem;
    }
    .url-label { font-size: 0.85rem; font-weight: 600; color: var(--muted); margin-bottom: 0.5rem; }
    .url-row { display: flex; gap: 0.5rem; flex-wrap: wrap; }
    .url-input {
      flex: 1 1 320px;
      padding: 0.6rem 0.8rem;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--code-bg);
      color: var(--text);
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 0.9rem;
    }
    .copy-btn {
      padding: 0.6rem 1rem;
      border-radius: 8px;
      border: 0;
      background: var(--accent);
      color: #ffffff;
      font-weight: 600;
      cursor: pointer;
    }
    .copy-btn:hover { background: var(--accent-hover); }
    .hint { margin: 0.65rem 0 0; font-size: 0.85rem; color: var(--muted); }
    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 0.92rem; }
    th, td { text-align: left; padding: 0.75rem 0.85rem; border-bottom: 1px solid var(--border); vertical-align: top; }
    th { font-size: 0.78rem; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); }
    tr:last-child td { border-bottom: 0; }
    .name { font-weight: 600; }
    .name a { color: var(--accent); text-decoration: none; }
    .name a:hover { text-decoration: underline; }
    .desc { font-size: 0.84rem; color: var(--muted); margin-top: 0.2rem; max-width: 340px; }
    code {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 0.85em;
      background: var(--code-bg);
      padding: 0.15rem 0.4rem;
      border-radius: 5px;
    }
    .chip, .badge {
      display: inline-block;
      background: var(--chip-bg);
      padding: 0.15rem 0.5rem;
      border-radius: 999px;
      font-size: 0.8rem;
      white-space: nowrap;
    }
    footer { margin-top: 1.5rem; font-size: 0.82rem; color: var(--muted); }
  </style>
</head>
<body>
  <main>
    <h1>${title}</h1>
    <p class="subtitle">Aperire extension repository (Schema v${manifest.schemaVersion} · API v${EXTENSION_API_VERSION} · ${manifest.extensions.length} source${manifest.extensions.length === 1 ? "" : "s"})</p>

    <section class="card">
      <div class="url-label">Repository Manifest URL</div>
      <div class="url-row">
        <input id="manifest-url" class="url-input" type="text" readonly value="manifest.json" aria-label="Repository Manifest URL" />
        <button id="copy-btn" class="copy-btn" type="button">Copy URL</button>
      </div>
      <p class="hint">In Aperire, open <strong>Settings &rarr; Extensions &rarr; Repositories</strong> and paste this URL.</p>
    </section>

    <section class="card">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Source</th>
              <th>ID</th>
              <th>Version</th>
              <th>Lang</th>
              <th>Domains</th>
              <th>Size</th>
              <th>SHA-256</th>
            </tr>
          </thead>
          <tbody>
${rows}
          </tbody>
        </table>
      </div>
    </section>

    <footer>Direct file: <a href="manifest.json">manifest.json</a></footer>
  </main>
  <script>
    (function () {
      var input = document.getElementById("manifest-url");
      var btn = document.getElementById("copy-btn");
      var resolved = new URL("manifest.json", window.location.href).href;
      input.value = resolved;
      btn.addEventListener("click", function () {
        navigator.clipboard.writeText(resolved).then(function () {
          btn.textContent = "Copied";
          setTimeout(function () { btn.textContent = "Copy URL"; }, 1800);
        });
      });
    })();
  </script>
</body>
</html>
`;
}

export async function buildAll(options: BuildOptions = {}): Promise<RepositoryManifest> {
  const rootDir = resolve(options.rootDir ?? import.meta.dir);
  const sourcesDir = resolve(options.sourcesDir ?? join(rootDir, "sources"));
  const outDir = resolve(options.outDir ?? parseArgValue("--out-dir") ?? join(rootDir, "dist"));
  const repositoryName =
    options.repositoryName ??
    parseArgValue("--repo-name") ??
    process.env.REPOSITORY_NAME ??
    DEFAULT_REPOSITORY_NAME;

  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });

  const sourceDirs = await discoverSourceDirs(sourcesDir);
  if (sourceDirs.length === 0) {
    throw new Error(`No extension packages found under ${sourcesDir}`);
  }

  const bundled: BundledExtensionEntry[] = [];
  const seenIds = new Set<string>();

  for (const sourceDir of sourceDirs) {
    const rawText = await readFile(join(sourceDir, "manifest.json"), "utf8");
    const manifest = validateManifest(JSON.parse(rawText), sourceDir);
    if (seenIds.has(manifest.id)) {
      throw new Error(`Duplicate extension id "${manifest.id}" found in ${sourceDir}`);
    }
    seenIds.add(manifest.id);

    const entryFile = `${manifest.id}.js`;
    const outFile = join(outDir, entryFile);

    const result = await Bun.build({
      entrypoints: [join(sourceDir, "src", "index.ts")],
      outdir: outDir,
      naming: entryFile,
      target: "browser",
      format: "iife",
      minify: true,
    });

    if (!result.success) {
      const details = result.logs.map((log) => log.message).join("\n");
      throw new Error(`Failed to build extension ${manifest.id}:\n${details}`);
    }

    const bytes = await readFile(outFile);
    const sha256 = createHash("sha256").update(bytes).digest("hex");

    const resolvedIcon = await bundleExtensionIcon(sourceDir, manifest);

    bundled.push({
      ...manifest,
      ...(resolvedIcon ? { icon: resolvedIcon } : {}),
      entry: entryFile,
      sha256,
      sizeBytes: bytes.byteLength,
    });
  }

  bundled.sort((a, b) => a.id.localeCompare(b.id));

  const repoManifest: RepositoryManifest = {
    schemaVersion: 1,
    repositoryName,
    extensions: bundled,
  };

  await writeFile(
    join(outDir, "manifest.json"),
    `${JSON.stringify(repoManifest, null, 2)}\n`,
    "utf8",
  );
  await writeFile(join(outDir, "index.html"), renderLandingPage(repoManifest), "utf8");

  return repoManifest;
}

const ICON_CANDIDATES = ["icon.png", "icon.webp", "icon.jpg", "icon.jpeg"];
const ICON_MIME_BY_EXT: Record<string, string> = {
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
};

async function bundleExtensionIcon(
  sourceDir: string,
  manifest: ExtensionManifest,
): Promise<string | undefined> {
  const explicit = manifest.icon?.trim();
  if (explicit && explicit.startsWith("data:")) {
    return explicit;
  }
  const candidates = explicit ? [explicit] : ICON_CANDIDATES;
  for (const relPath of candidates) {
    const absPath = resolve(sourceDir, relPath);
    if (!absPath.startsWith(resolve(sourceDir))) {
      throw new Error(`${sourceDir}: manifest.icon escapes source directory (${relPath})`);
    }
    try {
      const info = await stat(absPath);
      if (!info.isFile()) continue;
    } catch {
      if (explicit) {
        throw new Error(`${sourceDir}: manifest.icon file not found (${relPath})`);
      }
      continue;
    }
    const ext = extname(absPath).toLowerCase();
    const mime = ICON_MIME_BY_EXT[ext];
    if (!mime) {
      throw new Error(`${sourceDir}: unsupported manifest.icon format "${ext}" (expected png/webp/jpg/jpeg)`);
    }
    const bytes = await readFile(absPath);
    if (bytes.byteLength > MAX_ICON_BYTES) {
      throw new Error(`${sourceDir}: manifest.icon exceeds ${MAX_ICON_BYTES} bytes (${bytes.byteLength} bytes)`);
    }
    return `data:${mime};base64,${bytes.toString("base64")}`;
  }
  return undefined;
}

if (import.meta.main) {
  const manifest = await buildAll();
  console.log(
    `Built ${manifest.extensions.length} extension(s): ${manifest.extensions
      .map((ext) => `${ext.id}@${ext.version}`)
      .join(", ")}`,
  );
}
