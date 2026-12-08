import { cp, readFile, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

interface CliOptions {
  slug: string;
  id: string;
  name: string;
  domain: string;
  lang: string;
  description?: string;
}

const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
const ID_PATTERN = /^[a-z0-9]+(?:\.[a-z0-9-]+)+$/;
const DOMAIN_PATTERN = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const LANG_PATTERN = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;

const USAGE = `Usage:
  bun run new <folder-slug> --id=<ext.id> --name="<Display Name>" --domain=<example.com> --lang=<en|ja|zh> [--description="<Description>"]

Example:
  bun run new my-novel-site --id=com.mynovelsite --name="My Novel Site" --domain=mynovelsite.com --lang=en`;

function parseArgs(argv: string[]): CliOptions {
  let slug = "";
  const flags: Record<string, string> = {};

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === "--help" || token === "-h") {
      console.log(USAGE);
      process.exit(0);
    }
    if (token.startsWith("--")) {
      const eqIdx = token.indexOf("=");
      if (eqIdx !== -1) {
        flags[token.slice(2, eqIdx)] = token.slice(eqIdx + 1);
      } else if (i + 1 < argv.length && !argv[i + 1].startsWith("--")) {
        flags[token.slice(2)] = argv[++i];
      } else {
        throw new Error(`Missing value for flag ${token}`);
      }
    } else if (!slug) {
      slug = token;
    } else {
      throw new Error(`Unexpected positional argument: ${token}`);
    }
  }

  const id = (flags.id ?? "").trim();
  const name = (flags.name ?? "").trim();
  const domain = (flags.domain ?? "").trim().toLowerCase();
  const lang = (flags.lang ?? "").trim();
  const description = flags.description?.trim();

  if (!SLUG_PATTERN.test(slug)) {
    throw new Error(`Invalid <folder-slug> "${slug}". Expected lowercase letters, digits, and hyphens.`);
  }
  if (!ID_PATTERN.test(id)) {
    throw new Error(`Invalid --id "${id}". Expected reverse-domain format like "com.example.source".`);
  }
  if (!name) {
    throw new Error("Missing required --name flag.");
  }
  if (!DOMAIN_PATTERN.test(domain)) {
    throw new Error(`Invalid --domain "${domain}". Provide a bare hostname without protocol or path.`);
  }
  if (!LANG_PATTERN.test(lang)) {
    throw new Error(`Invalid --lang "${lang}". Expected a BCP-47 language tag like en, ja, or zh.`);
  }

  return { slug, id, name, domain, lang, description };
}

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function defaultWritingMode(lang: string): "vertical-rl" | "horizontal-tb" {
  return lang.toLowerCase().startsWith("ja") ? "vertical-rl" : "horizontal-tb";
}

function defaultAcceptLanguage(lang: string): string {
  const lower = lang.toLowerCase();
  if (lower.startsWith("ja")) return "ja,en-US;q=0.8,en;q=0.6";
  if (lower.startsWith("zh")) return "zh-CN,zh;q=0.9,en;q=0.6";
  return `${lang},en;q=0.8`;
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

export async function scaffoldSource(options: CliOptions, rootDir = resolve(import.meta.dir, "..")): Promise<string> {
  const templateDir = join(rootDir, "templates", "source-template");
  const targetDir = join(rootDir, "sources", options.slug);

  if (await exists(targetDir)) {
    throw new Error(`Target directory already exists: ${targetDir}`);
  }

  await cp(templateDir, targetDir, { recursive: true });

  const manifestPath = join(targetDir, "manifest.json");
  const manifest = {
    id: options.id,
    name: options.name,
    version: "1.0.0",
    apiVersion: 1,
    lang: options.lang,
    domains: [options.domain],
    description: options.description || `${options.name} extension for Aperire.`,
    homepageUrl: `https://${options.domain}`,
  };
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

  const escapedDomain = escapeRegExp(options.domain);
  const filesToUpdate = [
    join(targetDir, "src", "index.ts"),
    join(targetDir, "src", "parser.ts"),
    join(targetDir, "src", "index.test.ts"),
  ];

  for (const filePath of filesToUpdate) {
    let content = await readFile(filePath, "utf8");
    content = content
      .replaceAll("example\\.com", escapedDomain)
      .replaceAll("example.com", options.domain)
      .replaceAll("com.example.template", options.id)
      .replaceAll("Example Source", options.name)
      .replace('const DEFAULT_LANGUAGE = "en";', `const DEFAULT_LANGUAGE = "${options.lang}";`)
      .replace(
        'const DEFAULT_WRITING_MODE: WritingModeHint = "horizontal-tb";',
        `const DEFAULT_WRITING_MODE: WritingModeHint = "${defaultWritingMode(options.lang)}";`,
      )
      .replace(
        '"Accept-Language": "en-US,en;q=0.9",',
        `"Accept-Language": "${defaultAcceptLanguage(options.lang)}",`,
      );
    await writeFile(filePath, content, "utf8");
  }

  return targetDir;
}

if (import.meta.main) {
  try {
    const options = parseArgs(process.argv.slice(2));
    const targetDir = await scaffoldSource(options);
    console.log(`Created extension scaffold at ${targetDir}`);
    console.log("Next steps:");
    console.log(`  1. Implement selectors and endpoints in sources/${options.slug}/src/`);
    console.log("  2. Verify with: bun run typecheck && bun test && bun run build");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Error: ${message}\n\n${USAGE}`);
    process.exit(1);
  }
}
