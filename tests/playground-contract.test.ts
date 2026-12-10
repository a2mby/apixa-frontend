import { describe, expect, it } from "vitest";
import { parsePlaygroundMessage, rewriteApixaImports } from "../src/playground/messages";
import { exampleProject } from "../src/playground/project";
import { decodeCode, encodeCode, projectZip } from "../src/playground/share";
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
  });
});
