import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import snapshot from "../skills/snapshot.json";

const root = path.resolve(import.meta.dirname, "..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

const pages = [
  "local-docs/docs/assistants/index.md",
  "local-docs/docs/assistants/install.md",
  "local-docs/docs/assistants/apixa-integration.md",
  "local-docs/docs/assistants/apixa-upgrade.md",
];

const otherAgents = [
  "windsurf",
  "cline",
  "copilot",
  "aider",
  "junie",
  "kilocode",
  "antigravity",
  "openhands",
  "sourcegraph",
  "devin",
  "kiro",
  "codeium",
  "tabnine",
  "amazon q",
  "roo code",
  "claude desktop",
  "github copilot",
  "goose",
  "warp",
  "trae",
  "qwen",
  "openclaw",
  "mentat",
  "cody",
];

describe("skills snapshot", () => {
  it("pins tag v0.1.0 and the embedded compatibility and installer", () => {
    expect(snapshot.repository).toBe("https://github.com/a2mby/apixa-skills");
    expect(snapshot.tag).toBe("v0.1.0");
    expect(snapshot.commit).toBe("f65cf2cc94bc73ac2d502cea01ace1b8d7d5dab9");
    expect(snapshot.compatibility.skillsVersion).toBe("0.1.0");
    expect(snapshot.compatibility.testedApixaVersions).toEqual(["3.0.0"]);
    expect(snapshot.skills.map((skill) => skill.name)).toEqual(["apixa-integration", "apixa-upgrade"]);
    expect(snapshot.providers.installer.command).toBe("npx skills add a2mby/apixa-skills");
    expect(snapshot.skills.map((skill) => skill.references)).toEqual([
      [
        "contract.md",
        "core.md",
        "files.md",
        "mocking.md",
        "operations.md",
        "react.md",
        "validation.md",
        "verification.md",
      ],
      ["v2-to-v3.md"],
    ]);
    expect(snapshot.providers.agents.map((agent) => agent.flag)).toEqual([
      "claude-code",
      "codex",
      "cursor",
      "gemini-cli",
      "opencode",
    ]);
  });

  it("keeps the overview versions on the snapshot", () => {
    const overview = read("local-docs/docs/assistants/index.md");
    const skillsVersion = snapshot.compatibility.skillsVersion;
    const tested = snapshot.compatibility.testedApixaVersions;
    expect(overview).toContain(`<!-- skills-snapshot: ${skillsVersion} apixa@${tested[0]} -->`);
    const prose = overview.replace(/<!--[\s\S]*?-->/g, "");
    expect(prose).toContain(skillsVersion);
    for (const version of tested) expect(prose).toContain(`apixa@${version}`);
  });

  it("documents the installer, the repository, and only the five agents", () => {
    const flags = new Set(snapshot.providers.agents.map((agent) => agent.flag));
    expect(snapshot.providers.agents).toHaveLength(5);
    const install = read("local-docs/docs/assistants/install.md");
    for (const agent of snapshot.providers.agents) {
      expect(install).toContain(agent.name);
      expect(install).toContain(agent.flag);
      expect(install).toContain(agent.projectPath);
      expect(install).toContain(agent.globalPath);
      for (const extra of agent.alsoDiscovers ?? []) expect(install).toContain(extra);
    }
    expect(install).not.toMatch(/\buninstall\b|\bnpx skills remove\b|\bnpx skills update\b/i);

    for (const page of pages) {
      const body = read(page);
      expect(body, page).toContain(snapshot.providers.installer.command);
      expect(body, page).toContain(snapshot.repository);
      expect(body, page).not.toMatch(/github\.com\/a2mby\/apixa-skills\/(?:tree|blob)\/main/);
      for (const name of otherAgents) {
        expect(body, `${page} claims ${name}`).not.toMatch(new RegExp(`\\b${name}\\b`, "i"));
      }
      for (const match of body.matchAll(/(?:^|\s)-a\s+([a-z0-9-]+)/g)) {
        expect(flags.has(match[1]), `${page} flags ${match[1]}`).toBe(true);
      }
    }

    const integration = read("local-docs/docs/assistants/apixa-integration.md");
    const upgrade = read("local-docs/docs/assistants/apixa-upgrade.md");
    for (const file of snapshot.skills[0].references) expect(integration).toContain(file);
    for (const file of snapshot.skills[1].references) expect(upgrade).toContain(file);
  });

  it("matches compatibility.json and providers.json at the v0.1.0 tag", async () => {
    expect(snapshot.tag).toBe("v0.1.0");
    const base = `https://raw.githubusercontent.com/a2mby/apixa-skills/${snapshot.tag}`;
    expect(base).not.toContain("/main/");
    let compatibility: { skillsVersion: string; testedApixaVersions: string[] };
    let providers: { installer: { command: string }; agents: { flag: string }[] };
    try {
      [compatibility, providers] = await Promise.all([
        readJson(`${base}/compatibility.json`),
        readJson(`${base}/providers.json`),
      ]);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to fetch apixa-skills@${snapshot.tag}: ${message}`, { cause: error });
    }
    expect(compatibility.skillsVersion).toBe(snapshot.compatibility.skillsVersion);
    expect(compatibility.testedApixaVersions).toEqual(snapshot.compatibility.testedApixaVersions);
    expect(providers.installer.command).toBe(snapshot.providers.installer.command);
    expect(providers.agents.map((agent) => agent.flag)).toEqual(
      snapshot.providers.agents.map((agent) => agent.flag),
    );
    expect(compatibility).toEqual(snapshot.compatibility);
    expect(providers).toEqual(snapshot.providers);
  }, 30_000);
});

async function readJson(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} returned ${response.status} ${response.statusText}`);
  return response.json();
}
