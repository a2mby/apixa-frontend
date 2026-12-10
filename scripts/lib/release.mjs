// Release pin: the single place that knows how the portal finds, fetches and verifies the SDK
// revision its Stable documentation describes. Nothing here reads outside this repository.
import { spawnSync } from "node:child_process";
import { mkdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

const FULL_SHA = /^[0-9a-f]{40}$/;
const INTEGRITY = /^sha512-[A-Za-z0-9+/]+={0,2}$/;
const VERSION = /^\d+\.\d+\.\d+$/;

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

/**
 * A bare git repository under .cache that holds only the pinned commits. Files are read with
 * `git show`, so no working tree and no sibling checkout is involved. `APIXA_SDK_REPO` may point at
 * a local clone or mirror to fetch from; the commit SHAs still have to match.
 */
export async function openSdkSource({ websiteRoot, manifest }) {
  const cache = path.join(websiteRoot, ".cache/sdk.git");
  const remote = process.env.APIXA_SDK_REPO || manifest.release.git.repository;
  await mkdir(cache, { recursive: true });
  if (!(await exists(path.join(cache, "HEAD")))) git(["init", "--bare", "--quiet", cache]);
  for (const commit of new Set([manifest.release.git.releaseCommit, manifest.release.git.commit])) {
    if (spawnSync("git", ["--git-dir", cache, "cat-file", "-e", `${commit}^{commit}`]).status === 0) continue;
    git(["--git-dir", cache, "fetch", "--quiet", "--depth", "1", remote, commit]);
    const verified = git(["--git-dir", cache, "rev-parse", `${commit}^{commit}`]).trim();
    if (verified !== commit) throw new Error(`fetched ${verified} but the manifest pins ${commit}`);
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
