import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { auditDocumentation, linkDestinations } from "../scripts/verify-docs.mjs";

const install = {
  label: "src/content/docs/docs/getting-started/install.md",
  relativePath: "docs/getting-started/install.md",
  body: "Next: [Define your first API](/docs/getting-started/define-your-first-api/).",
};

const defined = {
  label: "src/content/docs/docs/getting-started/define-your-first-api.md",
  relativePath: "docs/getting-started/define-your-first-api.md",
  body: "Back to [install](/docs/getting-started/install).",
};

function audit(
  documents: { label: string; relativePath: string; body: string }[],
  extras: { sidebar?: unknown[]; guideSlugs?: string[]; requiredRoutes?: string[] } = {},
) {
  return auditDocumentation({
    documents,
    sidebar: extras.sidebar ?? [],
    guideSlugs: extras.guideSlugs ?? [
      "docs/getting-started/install",
      "docs/getting-started/define-your-first-api",
    ],
    requiredRoutes: extras.requiredRoutes ?? [],
  });
}

describe("documentation links", () => {
  it("ignores HTML end tags in examples and still rejects an autolink to agents", () => {
    const sample = audit([
      {
        ...install,
        body: "```tsx\nreturn (<ul><li>Ada</li></ul>);\n```\nSee [the next page](/docs/getting-started/define-your-first-api/).",
      },
      defined,
    ]);
    expect(sample.failures).toEqual([]);
    const autolink = audit([
      { ...install, body: "See </docs/guides/agents/> before you continue." },
      defined,
    ]);
    expect(autolink.failures.some((failure) => failure.includes("publishes") && failure.includes("/docs/guides/agents/"))).toBe(
      true,
    );
  });

  it("accepts generated guide links with or without a trailing slash", () => {
    const { failures } = audit([install, defined]);
    expect(failures).toEqual([]);
  });

  it("resolves a relative guide link against the page that contains it", () => {
    const { failures } = audit([
      install,
      {
        ...defined,
        body: "See [install](./install.md) and [the index](../index.md).",
      },
      {
        label: "src/content/docs/docs/index.md",
        relativePath: "docs/index.md",
        body: "Start at [install](/docs/getting-started/install/).",
      },
    ], { guideSlugs: ["docs/getting-started/install", "docs/getting-started/define-your-first-api", "docs"] });
    expect(failures).toEqual([]);
  });

  it("rejects site links into unpublished agent guides", () => {
    const bodies = [
      "[Agents](/docs/guides/agents/)",
      "[Agents](/docs/guides/agents)",
      "[Protocol](/docs/guides/agents/migrations/migrate-consumer-to-apixa.md)",
      "[Protocol](</docs/guides/agents/>)",
      '<a href="/docs/guides/agents/">Agents</a>',
      "[Next channel](/docs/next)",
    ];
    for (const body of bodies) {
      const { failures } = audit([{ ...install, body }, defined]);
      expect(failures, body).toContain(
        "src/content/docs/docs/getting-started/install.md publishes " + linkDestinations(body)[0],
      );
    }
  });

  it("rejects a relative link that lands in an unpublished tree", () => {
    const { failures } = audit([
      {
        label: "src/content/docs/docs/migrations/adopt-apixa.md",
        relativePath: "docs/migrations/adopt-apixa.md",
        body: "See [the protocol](../guides/agents/migrations/migrate-consumer-to-apixa.md).",
      },
      install,
      defined,
    ]);
    expect(failures[0]).toContain("publishes");
    expect(failures[0]).toContain("guides/agents");
  });

  it("does not treat a different docs path as the retired next channel", () => {
    const { failures } = audit([
      { ...install, body: "See [notes](/docs/next-steps/)." },
      defined,
    ]);
    expect(failures.some((failure) => failure.includes("publishes"))).toBe(false);
    expect(failures).toContain(
      "src/content/docs/docs/getting-started/install.md links to missing /docs/next-steps/",
    );
  });

  it("keeps GitHub copies of unpublished guides", () => {
    const { failures } = audit([
      {
        ...install,
        body: "See [the protocol](https://github.com/a2mby/apixa/blob/abc/docs/guides/agents/migrations/migrate-consumer-to-apixa.md).",
      },
      defined,
    ]);
    expect(failures).toEqual([]);
  });

  it("rejects a same-site absolute URL that publishes an excluded tree", () => {
    const { failures } = audit([
      {
        ...install,
        body: "See [agents](https://apixa.dev/docs/guides/agents/).",
      },
      defined,
    ]);
    expect(failures.some((failure) => failure.includes("publishes"))).toBe(true);
  });

  it("reports a guide link that was not generated", () => {
    const { failures } = audit([
      { ...install, body: "See [missing](../features/not-a-guide.md)." },
      defined,
    ]);
    expect(failures).toContain(
      "src/content/docs/docs/getting-started/install.md links to missing ../features/not-a-guide.md",
    );
  });

  it("still requires every manifest guide and the docs entry points", () => {
    const { failures } = auditDocumentation({
      documents: [install],
      sidebar: [{ label: "Elsewhere", link: "/docs/not-listed/" }],
      guideSlugs: ["docs/getting-started/install", "docs/features/mocking"],
    });
    expect(failures).toContain("missing generated guide /docs/features/mocking/");
    expect(failures).toContain("missing route /docs/");
    expect(failures).toContain("missing route /docs/guide/");
    expect(failures).toContain("missing route /docs/reference/");
    expect(failures).toContain("missing route /changelog/");
    expect(failures).toContain("missing route /migrations/");
    expect(failures).toContain("sidebar link missing /docs/not-listed/");
  });

  it("rejects a sidebar link into an unpublished tree", () => {
    const { failures } = audit([install, defined], {
      sidebar: [{ label: "Agents", link: "/docs/guides/agents" }],
    });
    expect(failures).toContain("sidebar publishes /docs/guides/agents");
  });

  it("accepts the prepared documentation tree", () => {
    const output = execFileSync(process.execPath, ["scripts/verify-docs.mjs"], {
      encoding: "utf8",
    });
    expect(output).toMatch(/documentation ok \(\d+ routes\)/);
  });
});
