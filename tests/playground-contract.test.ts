import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { frameDocument, parsePlaygroundMessage, rewriteApixaImports } from "../src/playground/messages";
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
