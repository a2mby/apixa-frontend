import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  apiCoverageDocument,
  isPublicExportName,
  planApiEntries,
  sanitizeTypeText,
} from "../scripts/lib/api-entries.mjs";

const root = path.resolve(import.meta.dirname, "..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

function installedPackage() {
  return JSON.parse(read("node_modules/apixa/package.json")) as {
    name: string;
    version: string;
    exports: Record<string, unknown>;
  };
}

function exclusions(): Record<string, string> {
  const file = path.join(root, "reference/api-exclusions.json");
  if (!existsSync(file)) return {};
  return JSON.parse(readFileSync(file, "utf8")) as Record<string, string>;
}

function specifiersFromExports(pkg: { name: string; exports: Record<string, unknown> }) {
  return Object.keys(pkg.exports).map((key) => (key === "." ? pkg.name : `${pkg.name}${key.slice(1)}`));
}

describe("api entry coverage", () => {
  it("plans every installed export from package.json", () => {
    const pkg = installedPackage();
    const planned = planApiEntries(pkg, exclusions());
    const doc = apiCoverageDocument(pkg, exclusions());

    expect(doc).toMatchObject({ package: pkg.name, version: pkg.version });
    expect(doc.entries.map((entry) => entry.exportKey)).toEqual(Object.keys(pkg.exports));
    expect(doc.entries.map((entry) => entry.specifier)).toEqual(specifiersFromExports(pkg));
    expect(planned.map((entry) => entry.specifier)).toEqual(doc.entries.map((entry) => entry.specifier));
    expect(doc.entries.every((entry) => entry.excluded === false)).toBe(true);

    expect(doc.entries.find((entry) => entry.exportKey === ".")).toMatchObject({
      specifier: "apixa",
      slug: "docs/reference/apixa",
    });
    expect(doc.entries.find((entry) => entry.exportKey === "./core")).toMatchObject({
      slug: "docs/reference/core",
    });
    expect(doc.entries.find((entry) => entry.exportKey === "./mocking")).toMatchObject({
      slug: "docs/reference/mocking",
    });
    expect(doc.entries.find((entry) => entry.exportKey === "./validation")).toMatchObject({
      slug: "docs/reference/validation",
    });
    expect(doc.entries.find((entry) => entry.exportKey === "./react")).toMatchObject({
      slug: "docs/reference/react",
    });
    expect(doc.entries.find((entry) => entry.exportKey === "./react/advanced")).toMatchObject({
      slug: "docs/reference/react-advanced",
    });
    expect(doc.entries.find((entry) => entry.exportKey === "./mocking/datasets/users")).toMatchObject({
      specifier: "apixa/mocking/datasets/users",
      slug: "docs/reference/mocking-datasets-users",
    });
    expect(doc.entries.find((entry) => entry.exportKey === "./mocking/register")).toMatchObject({
      specifier: "apixa/mocking/register",
      slug: "docs/reference/mocking-register",
      excluded: false,
    });

    expect(planned.find((entry) => entry.exportKey === "./core")?.sidebarLabel).toBe("Core");
    expect(planned.find((entry) => entry.exportKey === "./react/advanced")?.sidebarLabel).toBe(
      "React advanced",
    );
    expect(planned.find((entry) => entry.exportKey === "./mocking/node")?.sidebarLabel).toBe(
      "apixa/mocking/node",
    );

    for (const entry of planned) {
      expect(entry.typesPath, entry.exportKey).toBeTruthy();
      expect(existsSync(path.join(root, "node_modules/apixa", entry.typesPath as string))).toBe(true);
    }
  });

  it("gives a new export a page until an exclusion gives a reason", () => {
    const pkg = {
      name: "apixa",
      version: "0.0.0",
      exports: {
        ".": { types: "./dist/index.d.ts", import: "./dist/index.js" },
        "./fresh/entry": { types: "./dist/fresh/entry.d.ts", import: "./dist/fresh/entry.js" },
      },
    };
    const generated = apiCoverageDocument(pkg, {});
    expect(generated.entries.map((entry) => entry.specifier)).toEqual(["apixa", "apixa/fresh/entry"]);
    expect(generated.entries[1]).toMatchObject({
      exportKey: "./fresh/entry",
      slug: "docs/reference/fresh-entry",
      excluded: false,
      exportCount: 0,
    });

    const excluded = apiCoverageDocument(pkg, {
      "./fresh/entry": "Fixture entry used only to test exclusions.",
    });
    expect(excluded.entries[1]).toMatchObject({ excluded: true, specifier: "apixa/fresh/entry" });
    expect(() => apiCoverageDocument(pkg, { "./fresh/entry": "" })).toThrow(/one-sentence reason/);
    expect(() => apiCoverageDocument(pkg, { "./fresh/entry": "Too short" })).toThrow(/one-sentence reason/);
    expect(() => apiCoverageDocument(pkg, { "./fresh/entry": "First. Second." })).toThrow(/one-sentence reason/);
    expect(() => apiCoverageDocument(pkg, { "./missing": "Not an export." })).toThrow(/does not have/);
    expect(() =>
      apiCoverageDocument({ name: "apixa", version: "0.0.0", exports: { "./odd": { custom: true } } }, {}),
    ).toThrow(/api-exclusions/);
  });

  it("prepare writes coverage from the same helper specifiers", () => {
    const source = read("scripts/prepare.mjs");
    expect(source).toMatch(
      /import\s*\{[^}]*\bplanApiEntries\b[^}]*\}\s*from\s*"\.\/lib\/api-entries\.mjs"/,
    );
    expect(source).toMatch(
      /import\s*\{[^}]*\bapiCoverageDocument\b[^}]*\}\s*from\s*"\.\/lib\/api-entries\.mjs"/,
    );
    expect(source).toMatch(/planApiEntries\(\s*installed\s*,\s*exclusions\s*\)/);
    expect(source).toMatch(/apiCoverageDocument\(\s*installed\s*,\s*exclusions\s*,\s*counts\s*\)/);
    expect(source).toContain("isPublicExportName");

    const pkg = installedPackage();
    const doc = apiCoverageDocument(pkg, exclusions());
    expect(doc.entries.map((entry) => entry.specifier)).toEqual(specifiersFromExports(pkg));
  });

  it("skips internal names and rewrites absolute import types", () => {
    expect(isPublicExportName("defineApi")).toBe(true);
    expect(isPublicExportName("__esModule")).toBe(false);
    expect(isPublicExportName("__private")).toBe(false);
    const absolute =
      'typeof import("/tmp/node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/classic/external")';
    expect(sanitizeTypeText(absolute)).toBe('typeof import("zod")');
    expect(sanitizeTypeText('typeof import("zod")')).toBe('typeof import("zod")');
  });
});
