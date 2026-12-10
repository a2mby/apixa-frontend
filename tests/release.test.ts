import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  assertManifestShape,
  describeRelease,
  lockedIntegrity,
  openSdkSource,
} from "../scripts/lib/release.mjs";
import manifest from "../publish-manifest.json";

const root = path.resolve(import.meta.dirname, "..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

function walk(directory: string, accept: (file: string) => boolean): string[] {
  const found: string[] = [];
  for (const name of readdirSync(directory)) {
    const full = path.join(directory, name);
    if (statSync(full).isDirectory()) found.push(...walk(full, accept));
    else if (accept(full)) found.push(full);
  }
  return found;
}

describe("release pin", () => {
  it("has a well-formed manifest", () => {
    expect(() => assertManifestShape(manifest)).not.toThrow();
  });

  it("rejects an abbreviated commit and a missing integrity", () => {
    const broken = structuredClone(manifest);
    broken.release.git.commit = "459e8b5";
    broken.release.npm.integrity = "";
    expect(() => assertManifestShape(broken)).toThrow(/release\.git\.commit must be a 40-character/);
    expect(() => assertManifestShape(broken)).toThrow(/release\.npm\.integrity/);
  });

  it("agrees across manifest, package.json, lockfile and installed package", () => {
    const { release } = manifest;
    const pkg = JSON.parse(read("package.json"));
    expect(pkg.devDependencies[release.npm.package]).toBe(release.version);
    expect(lockedIntegrity(read("pnpm-lock.yaml"), release.npm.package, release.version)).toBe(
      release.npm.integrity,
    );
    const installed = JSON.parse(read(`node_modules/${release.npm.package}/package.json`));
    expect(installed.version).toBe(release.version);
  });

  it("derives labels from the manifest only", () => {
    const labels = describeRelease(manifest);
    expect(labels.install).toBe(`npm install apixa@${manifest.release.version}`);
    expect(labels.shortCommit).toHaveLength(7);
    expect(labels.blobBase).toContain(manifest.release.git.commit);
    expect(labels.blobBase).not.toContain("/main/");
  });

  it("parses lockfile integrity for the exact version only", () => {
    const lock = [
      "packages:",
      "",
      "  apixa@3.0.0:",
      "    resolution: {integrity: sha512-AAAA==}",
      "  apixa@3.0.0-rc.1:",
      "    resolution: {integrity: sha512-BBBB==}",
    ].join("\n");
    expect(lockedIntegrity(lock, "apixa", "3.0.0")).toBe("sha512-AAAA==");
    expect(lockedIntegrity(lock, "apixa", "3.0.1")).toBeUndefined();
  });
});

describe("no hardcoded versions", () => {
  const sources = [
    ...walk(path.join(root, "src"), (file) => /\.(astro|tsx?|mjs|css)$/.test(file)),
    ...walk(path.join(root, "examples"), (file) => file.endsWith(".ts")),
    path.join(root, "scripts/prepare.mjs"),
  ].filter((file) => !file.includes(`${path.sep}content${path.sep}`));

  it("keeps Apixa version numbers out of src/ and examples/", () => {
    // A dependency range such as ^4.0.0 is not a version of Apixa. Everything else is.
    const literal = /(?<![\^~\d.\w-])\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?/g;
    const offenders = sources.flatMap((file) =>
      (read(path.relative(root, file)).match(literal) ?? []).map(
        (match) => `${path.relative(root, file)}: ${match}`,
      ),
    );
    expect(offenders).toEqual([]);
  });

  it("does not mention release candidates, channels or dist-tags", () => {
    const stale = /\brc\.\d|release candidate|\bNext\b.*\bStable\b|dist-tag|\/docs\/next|apixa-(next|stable)/i;
    const offenders = sources.filter((file) => stale.test(read(path.relative(root, file))));
    expect(offenders.map((file) => path.relative(root, file))).toEqual([]);
  });
});

describe("no filesystem dependency outside this repository", () => {
  const files = [
    ...walk(path.join(root, "scripts"), (file) => /\.m?[jt]s$/.test(file)),
    ...["astro.config.mjs", "vitest.config.ts", "playwright.config.ts"].map((file) =>
      path.join(root, file),
    ),
    ...readdirSync(root)
      .filter((name) => /^tsconfig.*\.json$/.test(name))
      .map((name) => path.join(root, name)),
  ];

  it("never resolves a path above the repository root", () => {
    const escapes = [
      /["'`]\.\.\//, //                    "../something"
      /resolve\([^)]*["'`]\.\.["'`]\s*\)/, // resolve(x, "..")
      /\brepoRoot\b/,
    ];
    const offenders = files.flatMap((file) => {
      const text = readFileSync(file, "utf8");
      return escapes.filter((pattern) => pattern.test(text)).map(() => path.relative(root, file));
    });
    expect(offenders).toEqual([]);
  });
});

describe("pinned git source", () => {
  function sdkFixture() {
    const origin = mkdtempSync(path.join(tmpdir(), "apixa-origin-"));
    const run = (...args: string[]) =>
      execFileSync("git", ["-C", origin, ...args], { encoding: "utf8" }).trim();
    run("init", "--quiet");
    run("config", "user.email", "test@example.com");
    run("config", "user.name", "test");
    run("config", "commit.gpgsign", "false");
    writeFileSync(path.join(origin, "package.json"), '{"version":"1.0.0"}\n');
    execFileSync("mkdir", ["-p", path.join(origin, "src"), path.join(origin, "docs")]);
    writeFileSync(path.join(origin, "src/index.ts"), "export const a = 1;\n");
    writeFileSync(path.join(origin, "docs/guide.md"), "# Guide\n");
    run("add", ".");
    run("commit", "--quiet", "-m", "release");
    const releaseCommit = run("rev-parse", "HEAD");
    writeFileSync(path.join(origin, "docs/guide.md"), "# Guide\n\nFixed.\n");
    run("commit", "--quiet", "-am", "docs fix");
    const docsCommit = run("rev-parse", "HEAD");
    writeFileSync(path.join(origin, "src/index.ts"), "export const a = 2;\n");
    run("commit", "--quiet", "-am", "code change");
    const codeCommit = run("rev-parse", "HEAD");
    return { origin, releaseCommit, docsCommit, codeCommit };
  }

  it("fetches pinned commits by SHA and tells docs changes from code changes", async () => {
    const { origin, releaseCommit, docsCommit, codeCommit } = sdkFixture();
    const cache = mkdtempSync(path.join(tmpdir(), "apixa-cache-"));
    const previous = process.env.APIXA_SDK_REPO;
    process.env.APIXA_SDK_REPO = origin;
    try {
      const pinned = structuredClone(manifest);
      pinned.release.git.releaseCommit = releaseCommit;
      pinned.release.git.commit = docsCommit;
      const source = await openSdkSource({ websiteRoot: cache, manifest: pinned });
      expect(source.show(docsCommit, "docs/guide.md")).toContain("Fixed.");
      expect(source.show(releaseCommit, "docs/guide.md")).not.toContain("Fixed.");
      expect(source.list(docsCommit, "docs")).toEqual(["docs/guide.md"]);
      const codePaths = ["src", "package.json"];
      expect(source.changedFiles(releaseCommit, docsCommit, codePaths)).toEqual([]);

      pinned.release.git.commit = codeCommit;
      const again = await openSdkSource({ websiteRoot: cache, manifest: pinned });
      expect(again.changedFiles(releaseCommit, codeCommit, codePaths)).toEqual(["src/index.ts"]);
    } finally {
      if (previous === undefined) delete process.env.APIXA_SDK_REPO;
      else process.env.APIXA_SDK_REPO = previous;
    }
  });

  it("refuses a SHA the remote does not have", async () => {
    const { origin } = sdkFixture();
    const cache = mkdtempSync(path.join(tmpdir(), "apixa-cache-"));
    const previous = process.env.APIXA_SDK_REPO;
    process.env.APIXA_SDK_REPO = origin;
    try {
      const pinned = structuredClone(manifest);
      pinned.release.git.releaseCommit = "0".repeat(40);
      pinned.release.git.commit = "0".repeat(40);
      await expect(openSdkSource({ websiteRoot: cache, manifest: pinned })).rejects.toThrow();
    } finally {
      if (previous === undefined) delete process.env.APIXA_SDK_REPO;
      else process.env.APIXA_SDK_REPO = previous;
    }
  });
});

describe("generated documentation", () => {
  const generated = path.join(root, "src/content/docs");

  it.skipIf(!existsSync(generated))("describes only the pinned release", () => {
    const { version } = manifest.release;
    const pages = walk(generated, (file) => file.endsWith(".md"));
    expect(pages.length).toBeGreaterThan(100);
    const text = (page: string) => readFileSync(path.join(generated, page), "utf8");
    expect(text("docs/index.md")).toContain(`npm install apixa@${version}`);
    for (const page of ["docs/index.md", "migrations/index.md"]) {
      expect(text(page)).not.toMatch(/prerelease|release candidate|\brc\.\d/i);
    }
    const links = pages.flatMap((page) => readFileSync(page, "utf8").match(/\]\(([^)\s]+)\)/g) ?? []);
    expect(links.filter((link) => link.includes("/docs/next/"))).toEqual([]);
    expect(links.filter((link) => /\/blob\/main\//.test(link))).toEqual([]);
    expect(existsSync(path.join(generated, "docs/next"))).toBe(false);
  });
});
