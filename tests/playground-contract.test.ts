import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { frameDocument, parsePlaygroundMessage, rewriteApixaImports } from "../src/playground/messages";
import { exampleProject } from "../src/playground/project";
import { decodeCode, encodeCode, MAX_ENCODED, MAX_SOURCE, projectZip } from "../src/playground/share";
import { unzipSync, strFromU8 } from "fflate";
import { release } from "../src/release";

describe("playground messages", () => {
  it("accepts a matching result and drops a forged id", () => {
    expect(
      parsePlaygroundMessage(
        { source: "apixa-playground", id: 3, ok: true, result: [{ id: "1" }], logs: ["ok"] },
        3,
      )?.result,
    ).toEqual([{ id: "1" }]);
    expect(
      parsePlaygroundMessage({ source: "apixa-playground", id: 2, ok: true, result: "nope" }, 3),
    ).toBeNull();
    expect(parsePlaygroundMessage({ source: "other", id: 3, ok: true }, 3)).toBeNull();
  });

  it("rewrites package imports without embedding the site origin", () => {
    const rewritten = rewriteApixaImports(`import { defineApi } from "apixa";\n`);
    expect(rewritten).toContain('from "apixa-runtime:"');
    expect(rewritten).not.toContain("http");
  });

  it("drops a late result addressed to an older run", () => {
    const late = { source: "apixa-playground", id: 4, ok: true, result: "stale" };
    expect(parsePlaygroundMessage(late, 5)).toBeNull();
    expect(parsePlaygroundMessage({ ...late, id: 5 }, 5)?.result).toBe("stale");
  });

  it("rejects malformed results instead of rendering them", () => {
    expect(parsePlaygroundMessage(null, 1)).toBeNull();
    expect(parsePlaygroundMessage({ source: "apixa-playground", id: 1, ok: "yes" }, 1)).toBeNull();
    expect(parsePlaygroundMessage({ source: "apixa-playground", id: 1, ok: true, logs: "nope" }, 1)).toBeNull();
    expect(parsePlaygroundMessage({ source: "apixa-playground", id: 1, ok: true, error: 5 }, 1)).toBeNull();
    const circular: { self?: unknown } = {};
    circular.self = circular;
    expect(() =>
      parsePlaygroundMessage({ source: "apixa-playground", id: 1, ok: true, result: circular }, 1),
    ).not.toThrow();
  });

  it("pins the run id into the frame and keeps the runner script closed", () => {
    const document = frameDocument("runtime</script><script>alert(1)", "user</script>", 4);
    expect(document).toContain("id: 4");
    expect(document.split("</script>").length - 1).toBe(1);
    expect(document).toContain("connect-src 'none'");
    expect(document).not.toContain("allow-same-origin");
  });
});

describe("playground frame", () => {
  it("keeps the runner sandbox at allow-scripts only", () => {
    const source = readFileSync(new URL("../src/components/Playground.tsx", import.meta.url), "utf8");
    expect(source).toContain('sandbox="allow-scripts"');
    expect(source).not.toContain("allow-same-origin");
    expect(source).not.toContain("allow-popups");
    expect(source).not.toContain("allow-top-navigation");
    expect(source).not.toContain("allow-forms");
    expect(source).not.toContain("allow-scripts allow-");
  });
});

describe("downloadable project", () => {
  it("installs the pinned release from npm and keeps the example source", () => {
    const project = exampleProject(`export const result = [{ id: "1", name: "Rex" }];\n`);
    const manifest = JSON.parse(project.files["package.json"]);
    expect(manifest.dependencies.apixa).toBe(release.version);
    expect(manifest.dependencies.apixa).toMatch(/^\d+\.\d+\.\d+$/);
    expect(project.files["example.ts"]).toContain('name: "Rex"');
    expect(project.files["index.ts"]).toContain("./example.ts");
    expect(project.files["README.md"]).toContain("npm start");
  });

  it("zips every file inside one folder", () => {
    const project = exampleProject(`export const result = 1;\n`, "mock-pets");
    const files = unzipSync(projectZip(project));
    expect(Object.keys(files).sort()).toEqual(
      Object.keys(project.files).map((name) => `apixa-mock-pets/${name}`).sort(),
    );
    expect(strFromU8(files["apixa-mock-pets/example.ts"]!)).toContain("result = 1");
  });

  it("adds only the optional peers the example imports", () => {
    const core = JSON.parse(
      exampleProject(`import { defineApi } from "apixa";\n`).files["package.json"],
    );
    expect(Object.keys(core.dependencies).sort()).toEqual(["apixa", "tsx"]);
    const react = JSON.parse(
      exampleProject(`import { useResource } from "apixa/react";\n`).files["package.json"],
    );
    expect(react.dependencies).toHaveProperty("@tanstack/react-query");
    expect(react.dependencies).toHaveProperty("react");
    const zod = JSON.parse(
      exampleProject(`import { z } from "apixa/validation";\n`).files["package.json"],
    );
    expect(zod.dependencies).toHaveProperty("zod");
  });
});

describe("share links", () => {
  it("round-trips code through a URL-safe string", () => {
    const code = `import { defineApi } from "apixa";\n// Wiśniewska 🚀 & <tags>\nexport const result = await Promise.resolve(1);\n`;
    const encoded = encodeCode(code);
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeCode(encoded)).toBe(code);
  });

  it("rejects a damaged link instead of throwing", () => {
    expect(decodeCode("not-a-real-share-link")).toBeNull();
    expect(decodeCode("has spaces and / slashes")).toBeNull();
  });

  it("refuses links that are too long or inflate past the source limit", () => {
    expect(decodeCode("A".repeat(MAX_ENCODED + 1))).toBeNull();
    // A few kilobytes of compressed zeros inflate to megabytes.
    const bomb = encodeCode("0".repeat(MAX_SOURCE * 20));
    expect(bomb.length).toBeLessThan(MAX_ENCODED);
    expect(decodeCode(bomb)).toBeNull();
    const largest = "x".repeat(MAX_SOURCE);
    expect(decodeCode(encodeCode(largest))).toBe(largest);
  });
});
