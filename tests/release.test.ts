import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  assertManifestShape,
  describeRelease,
  ensureRelease,
  inspectGitCache,
  inspectInstalledPackage,
  lockedIntegrity,
  openSdkSource,
  pinStamp,
  registryDisagreement,
  stampMatches,
  verifyRelease,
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

  it("reuses a complete cache without the remote and rebuilds an invalid one", async () => {
    const { origin, releaseCommit } = sdkFixture();
    const cache = mkdtempSync(path.join(tmpdir(), "apixa-cache-"));
    const previous = process.env.APIXA_SDK_REPO;
    process.env.APIXA_SDK_REPO = origin;
    const pinned = structuredClone(manifest);
    pinned.release.git.releaseCommit = releaseCommit;
    pinned.release.git.commit = releaseCommit;
    const gitDir = path.join(cache, ".cache/sdk.git");
    try {
      await openSdkSource({ websiteRoot: cache, manifest: pinned });
      expect((await inspectGitCache(gitDir, [releaseCommit])).status).toBe("ready");

      process.env.APIXA_SDK_REPO = path.join(cache, "missing-remote");
      const cached = await openSdkSource({ websiteRoot: cache, manifest: pinned });
      expect(cached.show(releaseCommit, "package.json")).toContain("1.0.0");

      execFileSync("rm", [
        "-rf",
        path.join(gitDir, "config"),
        path.join(gitDir, "objects"),
        path.join(gitDir, "refs"),
      ]);
      writeFileSync(path.join(gitDir, "HEAD"), "not a git repository\n");
      writeFileSync(path.join(gitDir, "junk"), "corrupt");
      expect((await inspectGitCache(gitDir, [releaseCommit])).status).toBe("invalid");

      process.env.APIXA_SDK_REPO = origin;
      const repaired = await openSdkSource({ websiteRoot: cache, manifest: pinned });
      expect(repaired.show(releaseCommit, "docs/guide.md")).toContain("# Guide");
      expect((await inspectGitCache(gitDir, [releaseCommit])).status).toBe("ready");
    } finally {
      if (previous === undefined) delete process.env.APIXA_SDK_REPO;
      else process.env.APIXA_SDK_REPO = previous;
    }
  });

  it("fetches into an incomplete bare repository", async () => {
    const { origin, releaseCommit } = sdkFixture();
    const cache = mkdtempSync(path.join(tmpdir(), "apixa-cache-"));
    const gitDir = path.join(cache, ".cache/sdk.git");
    execFileSync("git", ["init", "--bare", "--quiet", gitDir]);
    expect((await inspectGitCache(gitDir, [releaseCommit])).status).toBe("incomplete");
    const previous = process.env.APIXA_SDK_REPO;
    process.env.APIXA_SDK_REPO = origin;
    try {
      const pinned = structuredClone(manifest);
      pinned.release.git.releaseCommit = releaseCommit;
      pinned.release.git.commit = releaseCommit;
      const source = await openSdkSource({ websiteRoot: cache, manifest: pinned });
      expect(source.show(releaseCommit, "src/index.ts")).toContain("export const a = 1");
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

describe("installed package artifacts", () => {
  it("reports a missing, invalid, outdated, and incomplete install", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "apixa-install-"));
    expect((await inspectInstalledPackage(dir, manifest)).status).toBe("missing");

    const pkgRoot = path.join(dir, "node_modules", "apixa");
    mkdirSync(pkgRoot, { recursive: true });
    writeFileSync(path.join(pkgRoot, "package.json"), "{");
    expect((await inspectInstalledPackage(dir, manifest)).status).toBe("invalid");

    writeFileSync(path.join(pkgRoot, "package.json"), JSON.stringify({ version: "2.0.0" }));
    expect((await inspectInstalledPackage(dir, manifest)).status).toBe("outdated");

    writeFileSync(
      path.join(pkgRoot, "package.json"),
      JSON.stringify({ version: manifest.release.version }),
    );
    const incomplete = await inspectInstalledPackage(dir, manifest);
    expect(incomplete.status).toBe("incomplete");
    expect(incomplete.missing).toContain("dist/index.js");
    expect(incomplete.missing).toContain("README.md");
  });

  it("accepts the package installed in this repository", async () => {
    expect((await inspectInstalledPackage(root, manifest)).status).toBe("ready");
  });
});

describe("registry and stamp", () => {
  const dist = {
    version: manifest.release.version,
    integrity: manifest.release.npm.integrity,
    shasum: manifest.release.npm.shasum,
  };

  it("accepts the pinned dist metadata and rejects a different tarball", () => {
    expect(registryDisagreement(manifest, dist)).toEqual([]);
    expect(registryDisagreement(manifest, { ...dist, integrity: "sha512-other" }).join("\n")).toMatch(/integrity/);
    expect(registryDisagreement(manifest, { ...dist, version: "9.9.9" }).join("\n")).toMatch(/9\.9\.9/);
    expect(registryDisagreement(manifest, { ...dist, shasum: "abc" }).join("\n")).toMatch(/shasum/);
  });

  it("treats a stamp from another pin as stale", () => {
    expect(stampMatches(pinStamp(manifest), manifest)).toBe(true);
    const stale = pinStamp(manifest);
    stale.commit = "a".repeat(40);
    expect(stampMatches(stale, manifest)).toBe(false);
    expect(stampMatches(null, manifest)).toBe(false);
  });
});

describe("verifyRelease disagreements", () => {
  it("names a dependency, lockfile, install, and git revision that do not match the pin", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "apixa-pin-"));
    writeFileSync(
      path.join(dir, "package.json"),
      JSON.stringify({ devDependencies: { apixa: "1.0.0" } }),
    );
    writeFileSync(
      path.join(dir, "pnpm-lock.yaml"),
      "packages:\n\n  apixa@1.0.0:\n    resolution: {integrity: sha512-nope==}\n",
    );
    mkdirSync(path.join(dir, "node_modules", "apixa"), { recursive: true });
    writeFileSync(
      path.join(dir, "node_modules/apixa/package.json"),
      JSON.stringify({ version: "1.0.0" }),
    );
    writeFileSync(path.join(dir, "node_modules/apixa/README.md"), "other\n");
    const sdk = {
      show: (_commit: string, file: string) =>
        file === "package.json" ? '{"version":"9.9.9"}' : "from-git\n",
      changedFiles: () => [],
    };
    let message = "";
    try {
      await verifyRelease({ websiteRoot: dir, manifest, sdk });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toMatch(/Release pin does not verify/);
    expect(message).toContain("package.json depends on apixa@1.0.0");
    expect(message).toContain("installed apixa is 1.0.0");
    expect(message).toContain("pnpm-lock.yaml integrity");
    expect(message).toContain("9.9.9");
    expect(message).toContain("README.md");
  });
});

describe("standalone resolution", () => {
  it("reads the pin from this repository when the working directory is elsewhere", () => {
    const modulePath = path.join(root, "scripts/lib/release.mjs");
    const out = execFileSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import { readManifest, describeRelease } from ${JSON.stringify(modulePath)};
         const manifest = await readManifest(${JSON.stringify(root)});
         process.stdout.write(describeRelease(manifest).spec);`,
      ],
      { cwd: tmpdir(), encoding: "utf8" },
    );
    expect(out).toBe(`apixa@${manifest.release.version}`);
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
    expect(existsSync(path.join(root, "public/runtime/apixa.js"))).toBe(true);
    expect(text("docs/index.md")).toContain(manifest.release.git.commit.slice(0, 7));
    const reference = text("docs/reference/index.md");
    expect(reference).toContain(`apixa@${version}`);
    expect(reference).not.toContain("2.0.0");
  });
});

describe("release alignment", () => {
  it("verifies the installed package, the registry, and the pinned commits together", async () => {
    const stampPath = path.join(root, ".cache/sdk-pin.json");
    mkdirSync(path.dirname(stampPath), { recursive: true });
    const stale = pinStamp(manifest);
    stale.integrity = "sha512-stale";
    writeFileSync(stampPath, JSON.stringify(stale));
    const sdk = await ensureRelease({ websiteRoot: root, manifest });
    expect(JSON.parse(sdk.show(manifest.release.git.releaseCommit, "package.json")).version).toBe(
      manifest.release.version,
    );
    expect(sdk.show(manifest.release.git.commit, "package.json")).toContain(manifest.release.version);
    expect(stampMatches(JSON.parse(read(".cache/sdk-pin.json")), manifest)).toBe(true);
    await ensureRelease({ websiteRoot: root, manifest });
  }, 120_000);
});
