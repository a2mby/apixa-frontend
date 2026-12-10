import { spawnSync } from "node:child_process";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import esbuild from "esbuild";
import ts from "typescript";

const websiteRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(websiteRoot, "..");
const contentRoot = path.join(websiteRoot, "src/content/docs");
const cacheRoot = path.join(websiteRoot, ".cache/apixa-2.0.0");
const manifest = JSON.parse(
  await readFile(path.join(websiteRoot, "publish-manifest.json"), "utf8"),
);
const notes = JSON.parse(await readFile(path.join(websiteRoot, "reference/notes.json"), "utf8"));

const rewritten = [];
const published = [];
const guideTitles = new Map();

await rm(contentRoot, { recursive: true, force: true });
await mkdir(contentRoot, { recursive: true });
await mkdir(path.join(websiteRoot, "public/runtime"), { recursive: true });
await mkdir(path.join(websiteRoot, "src/generated"), { recursive: true });

await ensureStablePackage();
const bundles = await buildBundles();
await writeGuides();
await writeStableGuide();
await writeChannelIndexes();
await writeChangelog();
await writeMigrations();
const apiCounts = await writeApiReference();
await writeSidebar();
await writeReport({ bundles, apiCounts });

async function ensureStablePackage() {
  const marker = path.join(cacheRoot, "package/package.json");
  if (await exists(marker)) return;
  await mkdir(cacheRoot, { recursive: true });
  const packed = spawnSync("npm", ["pack", "apixa@2.0.0", "--pack-destination", cacheRoot], {
    cwd: repoRoot,
    encoding: "utf8",
  });
  if (packed.status !== 0) {
    throw new Error(packed.stderr || packed.stdout || "npm pack apixa@2.0.0 failed");
  }
  const tarball = path.join(cacheRoot, "apixa-2.0.0.tgz");
  const extracted = spawnSync("tar", ["-xzf", tarball, "-C", cacheRoot], { encoding: "utf8" });
  if (extracted.status !== 0) throw new Error(extracted.stderr || "failed to extract apixa@2.0.0");
}

async function buildBundles() {
  const nextOut = path.join(websiteRoot, "public/runtime/apixa-next.js");
  const stableOut = path.join(websiteRoot, "public/runtime/apixa-stable.js");
  const validationOut = path.join(websiteRoot, "public/runtime/apixa-validation.js");
  const alias = {
    "@apixa/core": path.join(repoRoot, "packages/core/src/index.ts"),
    "@apixa/mocking": path.join(repoRoot, "packages/mocking/src/index.ts"),
    "@apixa/validation": path.join(repoRoot, "packages/validation/src/index.ts"),
    "@apixa/internal-shared": path.join(repoRoot, "packages/internal/shared/src/index.ts"),
  };
  await esbuild.build({
    absWorkingDir: repoRoot,
    entryPoints: [path.join(repoRoot, "src/index.ts")],
    bundle: true,
    format: "esm",
    platform: "browser",
    minify: true,
    outfile: nextOut,
    alias,
    logLevel: "silent",
  });
  await esbuild.build({
    absWorkingDir: repoRoot,
    entryPoints: [path.join(repoRoot, "src/validation.ts")],
    bundle: true,
    format: "esm",
    platform: "browser",
    minify: true,
    outfile: validationOut,
    alias,
    logLevel: "silent",
  });
  await esbuild.build({
    absWorkingDir: repoRoot,
    entryPoints: [path.join(cacheRoot, "package/dist/index.js")],
    bundle: true,
    format: "esm",
    platform: "browser",
    minify: true,
    outfile: stableOut,
    logLevel: "silent",
  });
  return {
    next: (await stat(nextOut)).size,
    validation: (await stat(validationOut)).size,
    stable: (await stat(stableOut)).size,
  };
}

async function writeGuides() {
  for (const guide of manifest.nextGuides) {
    const sourcePath = path.join(repoRoot, guide.source);
    const raw = await readFile(sourcePath, "utf8");
    const title = firstHeading(raw) ?? guide.slug;
    const body = stripFirstHeading(raw);
    const linked = rewriteMarkdownLinks(body, sourcePath, "next");
    const description = firstParagraph(linked);
    const page = `---
title: ${yaml(title)}
description: ${yaml(description)}
sidebar:
  order: ${guide.order}
  badge:
    text: Next
    variant: caution
---

This page is generated from \`${guide.source}\` for the repository version **3.0.0-rc.1**. It is development documentation. Stable documentation is [apixa 2.0.0](/docs/).

${guide.slug.endsWith("install") ? installCorrection() : ""}
${linked.trim()}
`;
    await writePage(`${guide.slug}.md`, page);
    guideTitles.set(guide.slug, title);
    published.push({ channel: "next", source: guide.source, route: `/${guide.slug}/` });
  }
}

async function writeStableGuide() {
  const sourcePath = path.join(cacheRoot, "package/README.md");
  const raw = await readFile(sourcePath, "utf8");
  const body = rewriteMarkdownLinks(stripFirstHeading(raw), sourcePath, "stable");
  const page = `---
title: Package guide shipped in apixa 2.0.0
description: The README from the published apixa@2.0.0 tarball, unchanged in technical content.
sidebar:
  order: 1
  badge:
    text: "2.0.0"
    variant: note
---

This is the README inside the npm tarball \`apixa@2.0.0\`, generated into the site at build time. It is the narrative documentation that release shipped. Relative links were pointed at the current GitHub tree because this repository has no \`2.0.0\` git tag to link to. Those targets can be newer than 2.0.0.

The README text still mentions older dist-tags. Do not follow an unqualified \`npm install apixa\` from that README. Rechecked on 2026-12-04, \`npm install apixa\` installs the \`latest\` tag, which is the prerelease \`3.0.0-rc.0\`. This page's package is Stable \`2.0.0\`: \`npm install apixa@2.0.0\`. The repository tree \`3.0.0-rc.1\` is not on npm.

${body.trim()}
`;
  await writePage("docs/guide.md", page);
  published.push({
    channel: "stable",
    source: "npm:apixa@2.0.0/README.md",
    route: "/docs/guide/",
  });
}

async function writeChannelIndexes() {
  await writePage(
    "docs/index.md",
    `---
title: Apixa 2.0.0
description: Stable documentation for the latest published Apixa version that is not a prerelease.
sidebar:
  order: 0
  badge:
    text: Stable
    variant: note
---

Stable means **apixa@2.0.0**, the latest published version without a prerelease suffix.

\`npm install apixa\` follows the \`latest\` dist-tag. Rechecked on 2026-12-04, that tag was **3.0.0-rc.0**, a prerelease. It is not Stable, and it is not this repository's unpublished 3.0.0-rc.1 tree. Install Stable with \`npm install apixa@2.0.0\`.

2.0.0 generates **16** built-in operations, including \`getBySlug\`, \`search\`, and \`upsert\`. It has no \`apixa/validation\` entry and no \`inspectSettings\`.

- [Package guide](/docs/guide/) is the README from that tarball.
- [API reference](/docs/reference/) is generated from that tarball's public declarations.
- [Next](/docs/next/) is this repository's 3.0.0-rc.1 tree.

There is no separate historical guide set in git. This repository has no release tags, so the published package is the Stable source.
`,
  );
  await writePage(
    "docs/next/index.md",
    `---
title: Apixa 3.0.0-rc.1
description: Development documentation for the current repository tree.
sidebar:
  order: 0
  badge:
    text: Next
    variant: caution
---

Next means the **working tree of this repository**, \`package.json\` version **3.0.0-rc.1**. That version is not on npm. Do not run \`npm install apixa@3.0.0-rc.1\`. The published \`latest\` tag rechecked on 2026-12-04 was the prerelease \`3.0.0-rc.0\`. Stable is \`npm install apixa@2.0.0\`.

This channel has 13 built-in operations. \`getBySlug\`, \`search\`, and \`upsert\` are not built-ins. \`settings\`, \`inspectSettings\`, \`emptyResponse\`, and \`apixa/validation\` are part of this tree.

Guides below are copied from \`docs/guides/humans/\` at build time. They are not a second copy you edit by hand. Edit the source file, then rebuild.

[Stable 2.0.0](/docs/) is a different API.
`,
  );
}

async function writeChangelog() {
  const sourcePath = path.join(repoRoot, "CHANGELOG.md");
  const raw = await readFile(sourcePath, "utf8");
  const body = rewriteMarkdownLinks(stripFirstHeading(raw), sourcePath, "next");
  await writePage(
    "changelog.md",
    `---
title: Changelog
description: Release notes from the repository CHANGELOG.md.
---

The text below is \`CHANGELOG.md\` from this repository. It still describes \`2.0.0\` as the published latest in its introduction. The npm registry rechecked on 2026-12-04 had \`latest\` at \`3.0.0-rc.0\` and did not have \`3.0.0-rc.1\`. \`npm install apixa\` installs that prerelease, not Stable.

${body.trim()}
`,
  );
}

async function writeMigrations() {
  await writePage(
    "migrations/index.md",
    `---
title: Migrations
description: How to move between Apixa versions, and how to adopt Apixa.
---

Version changes that have a guide:

- [v2 to v3](/docs/next/migrations/v2-to-v3/) documents the 3.0.0-rc breaking changes. It lives on Next because that is the tree the guide describes. The guide's own text still says \`3.0.0-rc.0\`; this repository is now \`3.0.0-rc.1\`.
- [Adopt Apixa](/docs/next/migrations/adopt-apixa/) is for a project that does not use Apixa yet.

Stable 2.0.0 does not ship a separate migration guide. Its package README is the [2.0.0 guide](/docs/guide/).

There is no published migration for \`3.0.0-rc.0\` to \`3.0.0-rc.1\` beyond the [changelog](/changelog/) entry for advanced settings.
`,
  );
}

async function writeApiReference() {
  const nextCounts = await emitReference({
    channel: "next",
    slugPrefix: "docs/next/reference",
    entries: [
      ["apixa", path.join(repoRoot, "src/index.ts"), true],
      ["core", path.join(repoRoot, "src/core.ts"), false],
      ["mocking", path.join(repoRoot, "src/mocking/index.ts"), false],
      ["validation", path.join(repoRoot, "src/validation.ts"), false],
      ["react", path.join(repoRoot, "src/react/index.ts"), false],
      ["react-advanced", path.join(repoRoot, "src/react/advanced.ts"), false],
    ],
    options: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      strict: true,
      skipLibCheck: true,
      jsx: ts.JsxEmit.ReactJSX,
      baseUrl: repoRoot,
      paths: {
        "@apixa/core": ["packages/core/src/index.ts"],
        "@apixa/mocking": ["packages/mocking/src/index.ts"],
        "@apixa/mocking/register": ["packages/mocking/src/register.ts"],
        "@apixa/mocking/node": ["packages/mocking/src/node.ts"],
        "@apixa/validation": ["packages/validation/src/index.ts"],
        "@apixa/react": ["packages/react/src/index.ts"],
        "@apixa/react/advanced": ["packages/react/src/advanced.ts"],
        "@apixa/internal-shared": ["packages/internal/shared/src/index.ts"],
      },
    },
    intro: `Generated from the public entry files in this repository (\`src/\`). Private modules are not listed unless a public entry re-exports them. Human notes sit above the generated signature where one was written.`,
  });
  const stableCounts = await emitReference({
    channel: "stable",
    slugPrefix: "docs/reference",
    entries: [
      ["apixa", path.join(cacheRoot, "package/dist/index.d.ts"), true],
      ["core", path.join(cacheRoot, "package/dist/core.d.ts"), false],
      ["mocking", path.join(cacheRoot, "package/dist/mocking/index.d.ts"), false],
      ["react", path.join(cacheRoot, "package/dist/react/index.d.ts"), false],
      ["react-advanced", path.join(cacheRoot, "package/dist/react/advanced.d.ts"), false],
    ],
    options: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      strict: true,
      skipLibCheck: true,
    },
    intro: `Generated from the declarations in the \`apixa@2.0.0\` tarball. \`apixa/validation\` is not an export of that version. Notes written for 3.0.0-rc.1 are not copied onto symbols whose meaning changed.`,
  });
  return { next: nextCounts, stable: stableCounts };
}

async function emitReference({ channel, slugPrefix, entries, options, intro }) {
  const counts = {};
  const catalogLinks = [];
  for (const [name, file, full] of entries) {
    const { symbols } = loadExports(file, options);
    counts[name] = symbols.length;
    if (!full) {
      const rows = symbols
        .map((symbol) => `| \`${escapeCell(symbol.name)}\` | ${escapeCell(symbol.kind)} |`)
        .join("\n");
      await writePage(
        `${slugPrefix}/${name}.md`,
        `---
title: ${yaml(`${channel === "next" ? "Next" : "2.0.0"} ${labelFor(name)}`)}
description: ${yaml(`Public exports of ${labelFor(name)}.`)}
sidebar:
  badge:
    text: ${channel === "next" ? "Next" : '"2.0.0"'}
    variant: ${channel === "next" ? "caution" : "note"}
---

${intro}

${symbols.length} exports. Signatures for the root \`apixa\` entry are on their own pages. This entry is the rest of the public surface.

| Export | Kind |
| --- | --- |
${rows}
`,
      );
      catalogLinks.push(`- [${labelFor(name)}](/${slugPrefix}/${name}/) (${symbols.length})`);
      continue;
    }
    const symbolLinks = [];
    const usedSlugs = new Set();
    for (const symbol of symbols) {
      let slug = symbol.name;
      if (usedSlugs.has(slug.toLowerCase())) slug = `${symbol.name}-2`;
      usedSlugs.add(slug.toLowerCase());
      const note = channel === "next" ? notes[symbol.name] : undefined;
      const signature = symbol.signatures.map((line) => fence(line)).join("\n\n");
      await writePage(
        `${slugPrefix}/apixa/${slug}.md`,
        `---
title: ${yaml(symbol.name)}
description: ${yaml(note ? firstSentence(note) : `Exported from apixa (${channel}).`)}
---

Exported from the root \`apixa\` entry (${channel === "next" ? "repository 3.0.0-rc.1" : "apixa@2.0.0"}).

${note ? `${note.trim()}\n\n` : "No additional explanation is written for this export. The signature is generated from the public declaration.\n\n"}
${signature || "_No signature text was produced for this export._"}
`,
      );
      symbolLinks.push(`- [${symbol.name}](/${slugPrefix}/apixa/${slug}/)`);
    }
    await writePage(
      `${slugPrefix}/index.md`,
      `---
title: ${yaml(channel === "next" ? "API reference (Next)" : "API reference (2.0.0)")}
description: Public entry points and root exports.
sidebar:
  order: 0
---

${intro}

## Root exports

${symbolLinks.join("\n")}

## Other public entries

${catalogLinks.join("\n")}
`,
    );
  }
  return counts;
}

function loadExports(file, options) {
  const program = ts.createProgram([file], options);
  const checker = program.getTypeChecker();
  const source = program.getSourceFile(file);
  if (!source) return { symbols: [] };
  const moduleSymbol = checker.getSymbolAtLocation(source);
  if (!moduleSymbol) return { symbols: [] };
  const exports = checker.getExportsOfModule(moduleSymbol);
  const symbols = exports
    .map((symbol) => describeExport(checker, symbol))
    .filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name));
  return { symbols };
}

function describeExport(checker, symbol) {
  const name = symbol.getName();
  if (name.startsWith("__")) return null;
  const resolved = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
  const declarations = resolved.getDeclarations() ?? [];
  const location = declarations[0] ?? symbol.valueDeclaration;
  const kind = kindOf(resolved);
  const signatures = [];
  if (location) {
    const type = checker.getTypeOfSymbolAtLocation(resolved, location);
    const calls = type.getCallSignatures();
    if (calls.length > 0) {
      for (const call of calls.slice(0, 6)) {
        signatures.push(clip(checker.signatureToString(call)));
      }
      if (calls.length > 6) signatures.push(`/* ${calls.length - 6} more call signatures */`);
    } else {
      signatures.push(clip(`${name}: ${checker.typeToString(type)}`));
    }
  }
  return { name, kind, signatures };
}

function kindOf(symbol) {
  const flags = symbol.getFlags();
  if (flags & ts.SymbolFlags.Function) return "function";
  if (flags & ts.SymbolFlags.Class) return "class";
  if (flags & ts.SymbolFlags.Interface) return "interface";
  if (flags & ts.SymbolFlags.TypeAlias) return "type";
  if (flags & ts.SymbolFlags.Enum) return "enum";
  if (flags & ts.SymbolFlags.Variable) return "value";
  if (flags & ts.SymbolFlags.Method) return "method";
  return "export";
}

function writeSidebar() {
  const guides = manifest.nextGuides;
  const sections = ["Getting started", "Features", "Migrations"];
  const nextItems = [{ label: "Overview", link: "/docs/next/" }];
  for (const section of sections) {
    nextItems.push({
      label: section,
      items: guides
        .filter((guide) => guide.section === section)
        .sort((a, b) => a.order - b.order)
        .map((guide) => ({
          label: guideTitles.get(guide.slug) ?? guide.slug,
          link: `/${guide.slug}/`,
        })),
    });
  }
  nextItems.push({
    label: "API reference",
    items: [
      { label: "Overview", link: "/docs/next/reference/" },
      { label: "Core", link: "/docs/next/reference/core/" },
      { label: "Mocking", link: "/docs/next/reference/mocking/" },
      { label: "Validation", link: "/docs/next/reference/validation/" },
      { label: "React", link: "/docs/next/reference/react/" },
      { label: "React advanced", link: "/docs/next/reference/react-advanced/" },
    ],
  });
  const sidebar = [
    {
      label: "Stable 2.0.0",
      items: [
        { label: "Overview", link: "/docs/" },
        { label: "Package guide", link: "/docs/guide/" },
        { label: "API reference", link: "/docs/reference/" },
        { label: "Core", link: "/docs/reference/core/" },
        { label: "Mocking", link: "/docs/reference/mocking/" },
        { label: "React", link: "/docs/reference/react/" },
        { label: "React advanced", link: "/docs/reference/react-advanced/" },
      ],
    },
    { label: "Next 3.0.0-rc.1", items: nextItems },
    { label: "Changelog", link: "/changelog/" },
    { label: "Migrations", link: "/migrations/" },
  ];
  return writeFile(
    path.join(websiteRoot, "src/generated/sidebar.json"),
    JSON.stringify(sidebar, null, 2),
  );
}

async function writeReport({ bundles, apiCounts }) {
  const excluded = manifest.excluded
    .map((item) => `| \`${item.path}\` | ${item.reason} |`)
    .join("\n");
  const publishedRows = published
    .map((item) => `| ${item.channel} | \`${item.source}\` | ${item.route} |`)
    .join("\n");
  const linkRows = rewritten
    .map((item) => `| \`${item.from}\` | \`${item.href}\` | ${item.target} |`)
    .join("\n");
  const report = `# Content migration report

Generated by \`website/scripts/prepare.mjs\`. Do not edit the generated Starlight pages by hand.

## Channels

| Channel | Source | What it is |
| --- | --- | --- |
| Stable | npm \`apixa@2.0.0\` | Latest published version without a prerelease suffix |
| Next | this repository, \`3.0.0-rc.1\` | Not published. npm \`latest\` was \`3.0.0-rc.0\` on 2026-12-03 |

No git tags are present, so Stable narrative docs are the tarball README plus generated declarations. Current human guides are not reused as Stable.

## Published

| Channel | Source | Route |
| --- | --- | --- |
${publishedRows}

API pages are generated as well. Export counts:

\`\`\`json
${JSON.stringify(apiCounts, null, 2)}
\`\`\`

Browser bundles (minified bytes): next ${bundles.next}, validation ${bundles.validation}, stable ${bundles.stable}.

## Excluded

| Path | Reason |
| --- | --- |
${excluded}

## Links rewritten off the site

Published pages do not keep relative links into unpublished files. Those links now go to GitHub \`main\`, which can be newer than Stable 2.0.0.

| Source | Original | Now |
| --- | --- | --- |
${linkRows || "| — | — | — |"}

## Needs a human update

- \`CHANGELOG.md\` and \`docs/public-api.md\` still say \`2.0.0\` is the npm latest. The registry did not match that on 2026-12-03. The site states the registry result and does not rewrite those files.
- \`docs/guides/humans/migrations/v2-to-v3.md\` names \`3.0.0-rc.0\`. The working tree is \`3.0.0-rc.1\`.
- Stable has no guide for behavior that exists only in 2.0.0 beyond the package README. Missing historical guides are identified here rather than backfilled.
`;
  await writeFile(path.join(websiteRoot, "CONTENT-REPORT.md"), report);
}

function rewriteMarkdownLinks(markdown, fromFile, channel) {
  return markdown.replace(/(!?)\[([^\]]*)\]\(([^)\s]+)([^)]*)\)/g, (full, bang, text, href) => {
    if (/^(https?:|mailto:|#)/.test(href)) return full;
    const [pathPart, hash] = href.split("#");
    if (!pathPart) return full;
    const absolute = path.resolve(path.dirname(fromFile), pathPart);
    const relative = path.relative(repoRoot, absolute);
    const guide = manifest.nextGuides.find((item) => item.source === relative);
    if (channel === "next" && guide) {
      return `${bang}[${text}](/${guide.slug}/${hash ? `#${hash}` : ""})`;
    }
    const githubPath = relative.split(path.sep).join("/");
    const target = `https://github.com/a2mby/apixa/blob/main/${githubPath}${hash ? `#${hash}` : ""}`;
    rewritten.push({ from: path.relative(repoRoot, fromFile), href, target });
    return `${bang}[${text}](${target})`;
  });
}

async function writePage(slug, contents) {
  const withDraft = contents.startsWith("---\n")
    ? contents.replace("---\n", "---\ndraft: false\n")
    : contents;
  const file = path.join(contentRoot, slug);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, withDraft);
}

function installCorrection() {
  return `The install commands copied below were written when these notes called 2.0.0 the npm latest tag. Rechecked on 2026-12-04:

- \`npm install apixa\` installs the \`latest\` tag: prerelease \`3.0.0-rc.0\`.
- Stable is \`npm install apixa@2.0.0\`.
- \`3.0.0-rc.1\` is this repository only. It is not an npm release.

`;
}

function firstHeading(markdown) {
  const match = markdown.match(/^#\s+(.+)$/m);
  return match?.[1]?.trim();
}

function stripFirstHeading(markdown) {
  return markdown.replace(/^#\s+.+\n+/, "");
}

function firstParagraph(markdown) {
  const plain = markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_`]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return clip(plain, 180);
}

function firstSentence(text) {
  const sentence = text.split(/(?<=\.)\s/)[0] ?? text;
  return clip(sentence, 180);
}

function labelFor(name) {
  if (name === "apixa") return "apixa";
  if (name === "react-advanced") return "apixa/react/advanced";
  return `apixa/${name}`;
}

function fence(code) {
  return `\`\`\`ts\n${code}\n\`\`\``;
}

function yaml(value) {
  return JSON.stringify(value);
}

function clip(value, max = 1200) {
  const text = value.replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  return `${text.slice(0, max)}…`;
}

function escapeCell(value) {
  return String(value).replaceAll("|", "\\|");
}

async function exists(file) {
  try {
    await stat(file);
    return true;
  } catch {
    return false;
  }
}
