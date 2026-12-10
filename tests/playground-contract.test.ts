import { describe, expect, it } from "vitest";
import { parsePlaygroundMessage, rewriteApixaImports } from "../src/playground/messages";
import { stackBlitzProject } from "../src/playground/stackblitz-project";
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

describe("StackBlitz project", () => {
  it("installs the pinned release from npm and keeps the example source", () => {
    const project = stackBlitzProject(`export const result = [{ id: "1", name: "Rex" }];\n`);
    const manifest = JSON.parse(project.files["package.json"]);
    expect(manifest.dependencies.apixa).toBe(release.version);
    expect(manifest.dependencies.apixa).toMatch(/^\d+\.\d+\.\d+$/);
    expect(project.files["example.ts"]).toContain('name: "Rex"');
    expect(project.files["index.ts"]).toContain("./example.ts");
    expect(project.template).toBe("node");
  });

  it("adds only the optional peers the example imports", () => {
    const core = JSON.parse(
      stackBlitzProject(`import { defineApi } from "apixa";\n`).files["package.json"],
    );
    expect(Object.keys(core.dependencies).sort()).toEqual(["apixa", "tsx"]);
    const react = JSON.parse(
      stackBlitzProject(`import { useResource } from "apixa/react";\n`).files["package.json"],
    );
    expect(react.dependencies).toHaveProperty("@tanstack/react-query");
    expect(react.dependencies).toHaveProperty("react");
    const zod = JSON.parse(
      stackBlitzProject(`import { z } from "apixa/validation";\n`).files["package.json"],
    );
    expect(zod.dependencies).toHaveProperty("zod");
  });
});
