import { describe, expect, it } from "vitest";
import { parsePlaygroundMessage, rewriteApixaImports } from "../src/playground/messages";
import { stableStackBlitzProject } from "../src/playground/stackblitz-project";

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

describe("StackBlitz project", () => {
  it("pins the published Stable package and keeps the example source", () => {
    const project = stableStackBlitzProject(`export const result = [{ id: "1", name: "Rex" }];\n`);
    const manifest = JSON.parse(project.files["package.json"]);
    expect(manifest.dependencies.apixa).toBe("2.0.0");
    expect(manifest.dependencies.apixa).not.toBe("3.0.0-rc.1");
    expect(project.files["index.ts"]).toContain('name: "Rex"');
    expect(project.template).toBe("node");
  });
});
