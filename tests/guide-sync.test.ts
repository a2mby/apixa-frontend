import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { guideLabelAtSnapshot, guidePathAtSnapshot } from "../scripts/lib/guide-links.mjs";
import { openSdkSource } from "../scripts/lib/release.mjs";
import manifest from "../publish-manifest.json";

const root = path.resolve(import.meta.dirname, "..");
const docsCommit = manifest.release.git.commit;
const guidesRoot = manifest.release.git.guidesRoot;

async function sdk() {
  return openSdkSource({ websiteRoot: root, manifest });
}

function guide(source: string) {
  return `${guidesRoot}/${source}`;
}

describe("pinned guide snapshot", () => {
  it("finds every published guide under guidesRoot at the docs commit", async () => {
    const source = await sdk();
    const present = new Set(source.list(docsCommit, guidesRoot));
    const missing = manifest.guides
      .map((item) => guide(item.source))
      .filter((file) => !present.has(file));
    expect(missing).toEqual([]);
  }, 120_000);

  it("describes schemas as part of stable 3.0.0", async () => {
    const source = await sdk();
    const schemas = source.show(docsCommit, guide("features/schemas.md"));
    expect(schemas).toContain("Implemented and released in stable `apixa@3.0.0`");
    // Only this guide. Migration and changelog text may still name historical candidates.
    expect(schemas).not.toMatch(/release candidate/i);
    expect(schemas).not.toMatch(/3\.0\.0-rc/);
    expect(schemas).not.toMatch(/final verification is pending/i);
  }, 120_000);

  it("does not link adopt-apixa at the removed agent or human guide trees", async () => {
    const source = await sdk();
    const adopt = source.show(docsCommit, guide("migrations/adopt-apixa.md"));
    const links = [...adopt.matchAll(/\[[^\]]*\]\(([^)\s]+)/g)].map((match) => match[1]);
    expect(links.filter((href) => /docs\/guides\/(?:agents|humans)/.test(href))).toEqual([]);
    expect(adopt).not.toContain("docs/guides/agents");
    expect(adopt).not.toContain("docs/guides/humans");
  }, 120_000);

  it("maps tarball README links from docs/guides/humans onto the docs snapshot", () => {
    expect(guidePathAtSnapshot("docs/decisions/006-operation-schema-and-simplified-api-state.md", guidesRoot)).toBe(
      "docs/decisions/006-operation-schema-and-simplified-api-state.md",
    );
    expect(guidePathAtSnapshot("docs/guides/humans/features/schemas.md", "docs/guides/humans")).toBe(
      "docs/guides/humans/features/schemas.md",
    );
    expect(guideLabelAtSnapshot("see docs/guides/humans/features/schemas.md", guidesRoot)).toBe(
      "see docs/guides/features/schemas.md",
    );

    const readme = readFileSync(path.join(root, "node_modules/apixa/README.md"), "utf8");
    const hrefs = [...readme.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)]
      .map((match) => match[1])
      .filter((href) => href.includes("docs/guides/humans"));
    expect(hrefs.length).toBeGreaterThan(0);

    const published = new Set(manifest.guides.map((item) => `${guidesRoot}/${item.source}`));
    const missed = [];
    for (const href of hrefs) {
      const [pathPart] = href.split("#");
      const target = path.posix.normalize(pathPart.replace(/^\.\//, ""));
      const relocated = guidePathAtSnapshot(target, guidesRoot);
      expect(relocated.startsWith("docs/guides/humans")).toBe(false);
      const kept =
        published.has(relocated) ||
        relocated.startsWith(`${guidesRoot}/contributing/`) ||
        relocated.endsWith("/README.md");
      if (!kept) missed.push(`${href} -> ${relocated}`);
    }
    expect(missed).toEqual([]);
  });
});
