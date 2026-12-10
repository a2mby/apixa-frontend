/**
 * The published tarball README still points at `docs/guides/humans/`.
 * Later docs snapshots moved those files to `guidesRoot` without changing the package.
 * Guide matching and GitHub blob URLs use the snapshot path.
 */
export function guidePathAtSnapshot(target, guidesRoot) {
  const legacy = "docs/guides/humans/";
  if (!guidesRoot || guidesRoot === "docs/guides/humans") return target;
  if (target === "docs/guides/humans") return guidesRoot;
  if (target.startsWith(legacy)) return `${guidesRoot}/${target.slice(legacy.length)}`;
  return target;
}

/** Link text that is itself an old humans path should name the snapshot path. */
export function guideLabelAtSnapshot(text, guidesRoot) {
  if (!guidesRoot || guidesRoot === "docs/guides/humans") return text;
  return text.replaceAll("docs/guides/humans/", `${guidesRoot}/`);
}
