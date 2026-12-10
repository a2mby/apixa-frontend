import manifest from "../publish-manifest.json";

/**
 * The one place the site learns which Apixa release it documents. The value comes from
 * `publish-manifest.json`, which `scripts/prepare.mjs` verifies against the installed package, the
 * lockfile and the pinned git revision. Do not write a version number anywhere else in `src/`.
 */
const { release: pinned } = manifest;

export const release = {
  version: pinned.version,
  package: pinned.npm.package,
  spec: `${pinned.npm.package}@${pinned.version}`,
  install: `npm install ${pinned.npm.package}@${pinned.version}`,
  repository: pinned.git.repository.replace(/\.git$/, ""),
  commit: pinned.git.commit,
  shortCommit: pinned.git.commit.slice(0, 7),
} as const;
