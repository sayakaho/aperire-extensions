import { createHash } from "node:crypto";
import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import { buildAll, validateManifest, type RepositoryManifest } from "./build";
import { scaffoldSource } from "./scripts/create-source";

describe("validateManifest", () => {
  const valid = {
    id: "com.example.books",
    name: "Example Books",
    version: "1.2.3",
    apiVersion: 1,
    lang: "en",
    domains: ["example.com"],
    description: "Sample description",
    homepageUrl: "https://example.com",
  };

  test("accepts a valid manifest and normalizes domains", () => {
    const parsed = validateManifest(
      { ...valid, domains: ["Example.COM", "example.com"] },
      "test",
    );
    expect(parsed.domains).toEqual(["example.com"]);
    expect(parsed.homepageUrl).toBe("https://example.com");
  });

  test("rejects non-HTTPS homepageUrl, bad id, wrong apiVersion, and invalid domain", () => {
    expect(() => validateManifest({ ...valid, homepageUrl: "http://example.com" }, "test")).toThrow(
      "https://",
    );
    expect(() => validateManifest({ ...valid, id: "Invalid_ID" }, "test")).toThrow("manifest.id");
    expect(() => validateManifest({ ...valid, apiVersion: 2 }, "test")).toThrow("apiVersion");
    expect(() => validateManifest({ ...valid, domains: ["https://example.com"] }, "test")).toThrow(
      "invalid domain",
    );
  });
});

describe("buildAll", () => {
  test("bundles sources into IIFE files, manifest.json, and index.html with valid SHA-256", async () => {
    const tempOut = await mkdtemp(join(tmpdir(), "aperire-ext-build-"));
    try {
      const manifest = await buildAll({ outDir: tempOut });
      expect(manifest.schemaVersion).toBe(1);
      expect(manifest.repositoryName).toBe("Aperire Extensions");
      expect(manifest.extensions.length).toBeGreaterThanOrEqual(1);

      const diskManifest = JSON.parse(
        await readFile(join(tempOut, "manifest.json"), "utf8"),
      ) as RepositoryManifest;
      expect(diskManifest).toEqual(manifest);

      const kakuyomu = diskManifest.extensions.find((ext) => ext.id === "jp.kakuyomu");
      expect(kakuyomu).toBeDefined();
      expect(kakuyomu?.entry).toBe("jp.kakuyomu.js");
      expect(kakuyomu?.icon).toMatch(/^data:image\/png;base64,/);

      const bundleBytes = await readFile(join(tempOut, kakuyomu!.entry));
      const actualHash = createHash("sha256").update(bundleBytes).digest("hex");
      expect(kakuyomu?.sha256).toBe(actualHash);
      expect(kakuyomu?.sizeBytes).toBe(bundleBytes.byteLength);

      const html = await readFile(join(tempOut, "index.html"), "utf8");
      expect(html).toContain("jp.kakuyomu");
      expect(html).toContain(kakuyomu!.sha256.slice(0, 12));
      expect(html).toContain("manifest.json");
    } finally {
      await rm(tempOut, { recursive: true, force: true });
    }
  });
});

describe("scaffoldSource", () => {
  test("scaffolds a valid, buildable source from templates/source-template", async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), "aperire-ext-scaffold-"));
    try {
      await cp(join(import.meta.dir, "sdk"), join(tempRoot, "sdk"), { recursive: true });
      await cp(join(import.meta.dir, "templates"), join(tempRoot, "templates"), { recursive: true });

      const targetDir = await scaffoldSource(
        {
          slug: "demo-site",
          id: "org.demosite.books",
          name: "Demo Books",
          domain: "demo.books.org",
          lang: "ja",
        },
        tempRoot,
      );

      const rawManifest = JSON.parse(await readFile(join(targetDir, "manifest.json"), "utf8"));
      const validated = validateManifest(rawManifest, targetDir);
      expect(validated).toEqual({
        id: "org.demosite.books",
        name: "Demo Books",
        version: "1.0.0",
        apiVersion: 1,
        lang: "ja",
        domains: ["demo.books.org"],
        description: "Demo Books extension for Aperire.",
        homepageUrl: "https://demo.books.org",
      });

      const indexSource = await readFile(join(targetDir, "src", "index.ts"), "utf8");
      expect(indexSource).toContain("demo\\.books\\.org");
      expect(indexSource).toContain('cookieDomains: ["demo.books.org"]');

      const parserSource = await readFile(join(targetDir, "src", "parser.ts"), "utf8");
      expect(parserSource).toContain('export const ORIGIN = "https://demo.books.org";');
      expect(parserSource).toContain('const DEFAULT_WRITING_MODE: WritingModeHint = "vertical-rl";');

      const built = await buildAll({
        rootDir: tempRoot,
        sourcesDir: join(tempRoot, "sources"),
        outDir: join(tempRoot, "dist"),
      });
      expect(built.extensions.map((e) => e.id)).toEqual(["org.demosite.books"]);
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });
});
