// Release pin: the single place that knows how the portal finds, fetches and verifies the SDK
// revision its documentation describes. Nothing here reads outside this repository.
import { spawnSync } from "node:child_process";
import { mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const FULL_SHA = /^[0-9a-f]{40}$/;
const INTEGRITY = /^sha512-[A-Za-z0-9+/]+={0,2}$/;
const VERSION = /^\d+\.\d+\.\d+$/;

/** Files the portal reads from the installed tarball. Missing any of them means the install is unusable. */
export const PACKAGE_FILES = [
  "package.json",
  "README.md",
  "dist/index.js",
  "dist/index.d.ts",
  "dist/validation.js",
  "dist/validation.d.ts",
  "dist/core.d.ts",
  "dist/mocking/index.d.ts",
  "dist/react/index.d.ts",
  "dist/react/advanced.d.ts",
];

/**
 * Paths whose changes would change what `npm publish` ships: the sources, the manifest, and the two
 * scripts `pnpm build:package` runs. Markdown is documentation and is excluded by the caller.
 */
export const CODE_PATHS = [
  "src",
  "packages",
  "scripts/build-declarations.mjs",
  "scripts/preserve-client-directive.mjs",
  "package.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  "tsup.publish.config.ts",
  "tsconfig.json",
  "tsconfig.publish.json",
];

export async function readManifest(websiteRoot) {
  const manifest = JSON.parse(await readFile(path.join(websiteRoot, "publish-manifest.json"), "utf8"));
  assertManifestShape(manifest);
  return manifest;
}

/** Pure shape check, so tests can run it without the network. */
export function assertManifestShape(manifest) {
  const { release } = manifest;
  const problems = [];
  if (!release) problems.push("missing release block");
  else {
    if (!VERSION.test(release.version ?? "")) problems.push("release.version must be x.y.z");
    if (!INTEGRITY.test(release.npm?.integrity ?? "")) problems.push("release.npm.integrity must be sha512-…");
    if (!release.npm?.package) problems.push("release.npm.package is required");
    for (const key of ["releaseCommit", "commit"]) {
      if (!FULL_SHA.test(release.git?.[key] ?? "")) problems.push(`release.git.${key} must be a 40-character SHA`);
    }
    if (!release.git?.repository?.startsWith("https://")) problems.push("release.git.repository must be an https URL");
    if (!release.git?.guidesRoot) problems.push("release.git.guidesRoot is required");
  }
  if (!Array.isArray(manifest.guides) || manifest.guides.length === 0) problems.push("guides must be a non-empty list");
  if (problems.length > 0) throw new Error(`publish-manifest.json is invalid:\n- ${problems.join("\n- ")}`);
}

/** Derived labels. Everything user-visible takes its version from here. */
export function describeRelease(manifest) {
  const { release } = manifest;
  const commit = release.git.commit;
  return {
    version: release.version,
    label: release.version,
    install: `npm install ${release.npm.package}@${release.version}`,
    package: release.npm.package,
    spec: `${release.npm.package}@${release.version}`,
    commit,
    shortCommit: commit.slice(0, 7),
    repository: release.git.repository.replace(/\.git$/, ""),
    blobBase: `${release.git.repository.replace(/\.git$/, "")}/blob/${commit}`,
  };
}

/** `pnpm-lock.yaml` records the integrity pnpm verified at install time. */
export function lockedIntegrity(lockText, name, version) {
  const match = lockText.match(
    new RegExp(`^  ${escapeRegExp(name)}@${escapeRegExp(version)}:\\n    resolution: \\{integrity: (sha512-[^,}\\s]+)`, "m"),
  );
  return match?.[1];
}

/**
 * Checks that the installed npm package, the lockfile, package.json and the pinned git revision all
 * describe the same release. Throws with every disagreement.
 */
export async function verifyRelease({ websiteRoot, manifest, sdk }) {
  const { release } = manifest;
  const problems = [];
  const pkgJson = JSON.parse(await readFile(path.join(websiteRoot, "package.json"), "utf8"));
  const declared = pkgJson.devDependencies?.[release.npm.package] ?? pkgJson.dependencies?.[release.npm.package];
  if (declared !== release.version) {
    problems.push(`package.json depends on ${release.npm.package}@${declared}, manifest pins ${release.version}`);
  }
  const installed = JSON.parse(
    await readFile(path.join(websiteRoot, "node_modules", release.npm.package, "package.json"), "utf8"),
  );
  if (installed.version !== release.version) {
    problems.push(`installed ${release.npm.package} is ${installed.version}, manifest pins ${release.version}`);
  }
  const lock = await readFile(path.join(websiteRoot, "pnpm-lock.yaml"), "utf8");
  const locked = lockedIntegrity(lock, release.npm.package, release.version);
  if (locked !== release.npm.integrity) {
    problems.push(`pnpm-lock.yaml integrity ${locked ?? "(missing)"} differs from the manifest integrity`);
  }
  for (const [label, commit] of [
    ["release commit", release.git.releaseCommit],
    ["docs commit", release.git.commit],
  ]) {
    const version = JSON.parse(sdk.show(commit, "package.json")).version;
    if (version !== release.version) problems.push(`package.json at the ${label} is ${version}, expected ${release.version}`);
  }
  const tarballReadme = await readFile(path.join(websiteRoot, "node_modules", release.npm.package, "README.md"), "utf8");
  if (sdk.show(release.git.releaseCommit, "README.md") !== tarballReadme) {
    problems.push("README.md in the npm package differs from README.md at the release commit");
  }
  if (release.git.commit !== release.git.releaseCommit) {
    const changed = sdk.changedFiles(release.git.releaseCommit, release.git.commit, CODE_PATHS);
    if (changed.length > 0) {
      problems.push(`docs commit changes code that ships in the package: ${changed.slice(0, 5).join(", ")}`);
    }
  }
  if (problems.length > 0) throw new Error(`Release pin does not verify:\n- ${problems.join("\n- ")}`);
}

/** What `node_modules/<package>` looks like relative to the pin. Does not touch the network. */
export async function inspectInstalledPackage(websiteRoot, manifest) {
  const name = manifest.release.npm.package;
  const expected = manifest.release.version;
  const root = path.join(websiteRoot, "node_modules", name);
  const missing = [];
  for (const file of PACKAGE_FILES) {
    if (!(await exists(path.join(root, file)))) missing.push(file);
  }
  if (missing.includes("package.json")) {
    return {
      status: "missing",
      version: null,
      missing,
      detail: `${name} is not installed. Run pnpm install.`,
    };
  }
  let version = null;
  try {
    version = JSON.parse(await readFile(path.join(root, "package.json"), "utf8")).version;
  } catch {
    return {
      status: "invalid",
      version: null,
      missing,
      detail: `${name}/package.json is not valid JSON. Run pnpm install.`,
    };
  }
  if (version !== expected) {
    return {
      status: "outdated",
      version,
      missing,
      detail: `installed ${name} is ${version}, manifest pins ${expected}. Run pnpm install.`,
    };
  }
  if (missing.length > 0) {
    return {
      status: "incomplete",
      version,
      missing,
      detail: `installed ${name}@${version} is missing ${missing.join(", ")}. Run pnpm install.`,
    };
  }
  return { status: "ready", version, missing, detail: "" };
}

/**
 * `missing` — no cache. `incomplete` — a git repo that does not contain every pinned commit.
 * `invalid` — a cache directory git cannot use. `ready` — every pinned commit is present.
 */
export async function inspectGitCache(cacheDir, commits) {
  if (!(await exists(cacheDir))) return { status: "missing" };
  const head = path.join(cacheDir, "HEAD");
  if (!(await exists(head))) {
    let names = [];
    try {
      names = await readdir(cacheDir);
    } catch {
      return { status: "invalid" };
    }
    return names.length === 0 ? { status: "missing" } : { status: "invalid" };
  }
  const bare = spawnSync("git", ["--git-dir", cacheDir, "rev-parse", "--is-bare-repository"], {
    encoding: "utf8",
  });
  if (bare.status !== 0 || bare.stdout.trim() !== "true") return { status: "invalid" };
  for (const commit of commits) {
    const type = spawnSync("git", ["--git-dir", cacheDir, "cat-file", "-t", `${commit}^{commit}`], {
      encoding: "utf8",
    });
    if (type.status !== 0) return { status: "incomplete", commit };
    if (type.stdout.trim() !== "commit") return { status: "invalid", commit };
  }
  return { status: "ready" };
}

/** Compares an `npm view` document with the pin. Pure, so tests do not call the registry. */
export function registryDisagreement(manifest, dist) {
  const { release } = manifest;
  const problems = [];
  if (dist?.version !== release.version) {
    problems.push(
      `npm reports ${release.npm.package}@${dist?.version ?? "nothing"}, manifest pins ${release.version}`,
    );
  }
  if (dist?.integrity !== release.npm.integrity) {
    problems.push(`npm integrity ${dist?.integrity ?? "(missing)"} differs from the manifest`);
  }
  if (release.npm.shasum && dist?.shasum !== release.npm.shasum) {
    problems.push(`npm shasum ${dist?.shasum ?? "(missing)"} differs from the manifest`);
  }
  return problems;
}

export function pinStamp(manifest) {
  const { release } = manifest;
  return {
    version: release.version,
    integrity: release.npm.integrity,
    shasum: release.npm.shasum ?? null,
    releaseCommit: release.git.releaseCommit,
    commit: release.git.commit,
  };
}

export function stampMatches(stamp, manifest) {
  if (!stamp || typeof stamp !== "object") return false;
  const expected = pinStamp(manifest);
  return (
    stamp.version === expected.version &&
    stamp.integrity === expected.integrity &&
    stamp.shasum === expected.shasum &&
    stamp.releaseCommit === expected.releaseCommit &&
    stamp.commit === expected.commit
  );
}

function pinnedCommits(manifest) {
  return [...new Set([manifest.release.git.releaseCommit, manifest.release.git.commit])];
}

function stampFile(websiteRoot) {
  return path.join(websiteRoot, ".cache/sdk-pin.json");
}

/**
 * A bare git repository under .cache that holds only the pinned commits. Files are read with
 * `git show`, so no working tree and no sibling checkout is involved. `APIXA_SDK_REPO` may point at
 * a local clone or mirror to fetch from; the commit SHAs still have to match.
 *
 * A cache that git cannot read is deleted and fetched again. A cache that is simply missing the
 * pinned commits is fetched into, so a later pin does not re-download commits it already has.
 */
export async function openSdkSource({ websiteRoot, manifest }) {
  const cache = path.join(websiteRoot, ".cache/sdk.git");
  const remote = process.env.APIXA_SDK_REPO || manifest.release.git.repository;
  const commits = pinnedCommits(manifest);
  let state = await inspectGitCache(cache, commits);
  if (state.status === "invalid") {
    await rm(cache, { recursive: true, force: true });
    state = { status: "missing" };
  }
  if (state.status === "missing") {
    await mkdir(cache, { recursive: true });
    git(["init", "--bare", "--quiet", cache]);
  }
  if (state.status !== "ready") {
    for (const commit of commits) {
      if ((await inspectGitCache(cache, [commit])).status === "ready") continue;
      git(["--git-dir", cache, "fetch", "--quiet", "--depth", "1", remote, commit]);
      const verified = git(["--git-dir", cache, "rev-parse", `${commit}^{commit}`]).trim();
      if (verified !== commit) throw new Error(`fetched ${verified} but the manifest pins ${commit}`);
    }
  }
  const after = await inspectGitCache(cache, commits);
  if (after.status !== "ready") {
    throw new Error(
      `SDK git cache is ${after.status}${after.commit ? ` (${after.commit})` : ""}. Fetch from ${remote} did not repair it.`,
    );
  }
  const run = (args) => git(["--git-dir", cache, ...args]);
  return {
    show: (commit, file) => run(["show", `${commit}:${file}`]),
    list: (commit, directory) =>
      run(["ls-tree", "-r", "--name-only", commit, `${directory}/`]).split("\n").filter(Boolean),
    changedFiles: (from, to, paths) =>
      run(["diff", "--name-only", from, to, "--", ...paths, ":(exclude,glob)**/*.md"]).split("\n").filter(Boolean),
  };
}

/**
 * The check `prepare` runs before it generates anything. The installed package and the git cache are
 * classified first, so a missing or corrupt artifact fails before page generation. The npm registry
 * is consulted when `.cache/sdk-pin.json` is absent or was written for a different pin.
 */
export async function ensureRelease({ websiteRoot, manifest }) {
  const installed = await inspectInstalledPackage(websiteRoot, manifest);
  if (installed.status !== "ready") {
    throw new Error(`Installed SDK package is ${installed.status}: ${installed.detail}`);
  }
  const sdk = await openSdkSource({ websiteRoot, manifest });
  const stampPath = stampFile(websiteRoot);
  let stamp = null;
  try {
    stamp = JSON.parse(await readFile(stampPath, "utf8"));
  } catch {
    stamp = null;
  }
  if (!stampMatches(stamp, manifest)) {
    const dist = fetchRegistryDist(manifest.release.npm.package, manifest.release.version);
    const problems = registryDisagreement(manifest, dist);
    if (problems.length > 0) {
      throw new Error(`npm registry does not match the release pin:\n- ${problems.join("\n- ")}`);
    }
  }
  await verifyRelease({ websiteRoot, manifest, sdk });
  await mkdir(path.dirname(stampPath), { recursive: true });
  await writeFile(stampPath, `${JSON.stringify(pinStamp(manifest), null, 2)}\n`);
  return sdk;
}

function fetchRegistryDist(name, version) {
  const result = spawnSync("npm", ["view", `${name}@${version}`, "--json"], {
    encoding: "utf8",
    maxBuffer: 8 * 1024 * 1024,
  });
  if (result.status !== 0) {
    throw new Error(
      `npm view ${name}@${version} failed: ${(result.stderr || result.stdout || "no output").trim()}`,
    );
  }
  const doc = JSON.parse(result.stdout);
  const item = Array.isArray(doc) ? doc[0] : doc;
  return {
    version: item?.version,
    integrity: item?.dist?.integrity,
    shasum: item?.dist?.shasum,
  };
}

function git(args) {
  const result = spawnSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${(result.stderr || result.stdout).trim()}`);
  }
  return result.stdout;
}

async function exists(file) {
  try {
    await stat(file);
    return true;
  } catch {
    return false;
  }
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
