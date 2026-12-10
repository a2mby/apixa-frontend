// Pure planning for API reference pages. prepare.mjs is the only writer; tests import this module
// and compare it with node_modules/<package>/package.json, so a new export is covered without a
// previous prepare run.

const NESTED_CONDITIONS = ["import", "default", "node", "browser", "require"];

const SHORT_LABELS = {
  "docs/reference/core": "Core",
  "docs/reference/mocking": "Mocking",
  "docs/reference/validation": "Validation",
  "docs/reference/react": "React",
  "docs/reference/react-advanced": "React advanced",
};

/** Compiler-emitted helpers are not part of the public reference. */
export function isPublicExportName(name) {
  return typeof name === "string" && name.length > 0 && !name.startsWith("__");
}

/**
 * Turns `typeof import("/…/node_modules/zod/…")` into `typeof import("zod")`.
 * Checker text otherwise embeds the machine-local package path.
 */
export function sanitizeTypeText(text) {
  return String(text).replace(/typeof import\("([^"]+)"\)/g, (full, spec) => {
    if (!spec.includes("node_modules/") && !spec.startsWith("/")) return full;
    const last = spec.split("node_modules/").pop();
    const bits = last.split("/");
    const pkg = bits[0]?.startsWith("@") ? `${bits[0]}/${bits[1]}` : bits[0];
    if (!pkg) return full;
    return `typeof import("${pkg}")`;
  });
}

/**
 * One planned page per `exports` key.
 * `exclusions` maps an export key (for example `./internal`) to a one-sentence reason.
 * A key that is not excluded and has no declaration file throws, so it cannot be skipped quietly.
 */
export function planApiEntries(packageJson, exclusions = {}) {
  const exportsField = packageJson?.exports;
  if (!exportsField || typeof exportsField !== "object" || Array.isArray(exportsField)) {
    throw new Error("package exports field is missing");
  }
  const reasons = normalizeExclusions(exclusions);
  const exportKeys = Object.keys(exportsField);
  const unknown = Object.keys(reasons).filter((key) => !exportKeys.includes(key));
  if (unknown.length > 0) {
    throw new Error(
      `reference/api-exclusions.json names exports the package does not have: ${unknown.join(", ")}`,
    );
  }

  const seen = new Set();
  return exportKeys.map((exportKey) => {
    const excluded = Object.prototype.hasOwnProperty.call(reasons, exportKey);
    if (excluded) assertExclusionReason(exportKey, reasons[exportKey]);
    const specifier = specifierFor(packageJson.name, exportKey);
    const slug = slugFor(exportKey);
    if (seen.has(slug)) throw new Error(`API reference slug collision on ${slug}`);
    seen.add(slug);
    const typesPath = declarationTarget(exportsField[exportKey]);
    const importPath = runtimeTarget(exportsField[exportKey]);
    if (!excluded && !typesPath) {
      throw new Error(
        `Cannot resolve a declaration file for ${exportKey}. Add it to reference/api-exclusions.json with a one-sentence reason, or teach scripts/lib/api-entries.mjs to resolve it.`,
      );
    }
    return {
      specifier,
      exportKey,
      slug,
      typesPath,
      importPath,
      excluded,
      root: exportKey === ".",
      sidebarLabel: SHORT_LABELS[slug] ?? specifier,
    };
  });
}

/** Coverage file written by prepare. `counts` maps export keys to named export totals. */
export function apiCoverageDocument(packageJson, exclusions = {}, counts = {}) {
  return {
    package: packageJson.name,
    version: packageJson.version,
    entries: planApiEntries(packageJson, exclusions).map((entry) => ({
      specifier: entry.specifier,
      exportKey: entry.exportKey,
      slug: entry.slug,
      exportCount: Object.prototype.hasOwnProperty.call(counts, entry.exportKey)
        ? counts[entry.exportKey]
        : 0,
      excluded: entry.excluded,
    })),
  };
}

function normalizeExclusions(exclusions) {
  if (exclusions == null) return {};
  if (typeof exclusions !== "object" || Array.isArray(exclusions)) {
    throw new Error(
      "reference/api-exclusions.json must be an object of export keys to one-sentence reasons",
    );
  }
  return exclusions;
}

function assertExclusionReason(exportKey, reason) {
  const text = typeof reason === "string" ? reason.trim() : "";
  const body = text.endsWith(".") ? text.slice(0, -1) : text;
  if (!text || text.includes("\n") || !text.endsWith(".") || body.includes(".")) {
    throw new Error(
      `reference/api-exclusions.json entry ${exportKey} needs a one-sentence reason.`,
    );
  }
}

function specifierFor(packageName, exportKey) {
  if (exportKey === ".") return packageName;
  if (exportKey.startsWith("./")) return `${packageName}${exportKey.slice(1)}`;
  return `${packageName}/${exportKey}`;
}

function slugFor(exportKey) {
  if (exportKey === ".") return "docs/reference/apixa";
  const tail = (exportKey.startsWith("./") ? exportKey.slice(2) : exportKey).replaceAll("/", "-");
  if (!tail || tail === "." || tail.includes("..")) {
    throw new Error(`Cannot build a reference slug for export ${exportKey}`);
  }
  return `docs/reference/${tail}`;
}

function declarationTarget(value) {
  const types = walk(value, "types");
  if (types && isDeclarationFile(types)) return types;
  const runtime = runtimeTarget(value);
  if (!runtime) return null;
  if (isDeclarationFile(runtime)) return runtime;
  if (/\.(m|c)?js$/.test(runtime)) return runtime.replace(/\.(m|c)?js$/, ".d.ts");
  return null;
}

function runtimeTarget(value) {
  for (const condition of ["import", "default", "require"]) {
    const found = walk(value, condition);
    if (!found || isDeclarationFile(found)) continue;
    return found;
  }
  return null;
}

function isDeclarationFile(file) {
  return file.endsWith(".d.ts") || file.endsWith(".d.mts") || file.endsWith(".d.cts");
}

function walk(value, condition, seen = new Set()) {
  if (typeof value === "string") return value;
  if (value == null || typeof value !== "object") return null;
  if (seen.has(value)) return null;
  seen.add(value);
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = walk(item, condition, seen);
      if (found) return found;
    }
    return null;
  }
  if (typeof value[condition] === "string") return value[condition];
  if (value[condition] != null && typeof value[condition] === "object") {
    const nested = walk(value[condition], condition, seen);
    if (nested) return nested;
  }
  for (const key of NESTED_CONDITIONS) {
    if (value[key] == null) continue;
    const nested = walk(value[key], condition, seen);
    if (nested) return nested;
  }
  return null;
}
