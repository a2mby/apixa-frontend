import { mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import esbuild from "esbuild";
import ts from "typescript";
import { guideLabelAtSnapshot, guidePathAtSnapshot } from "./lib/guide-links.mjs";
import { describeRelease, ensureRelease, readManifest } from "./lib/release.mjs";

// Every path below is inside this repository. The SDK arrives as the pinned npm package in
// node_modules and as git objects fetched at the pinned commit; see scripts/lib/release.mjs.
const websiteRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const contentRoot = path.join(websiteRoot, "src/content/docs");
const manifest = await readManifest(websiteRoot);
const release = describeRelease(manifest);
const git = manifest.release.git;
const packageRoot = path.join(websiteRoot, "node_modules", manifest.release.npm.package);
const notes = JSON.parse(await readFile(path.join(websiteRoot, "reference/notes.json"), "utf8"));

const rewritten = [];
const published = [];
const guideTitles = new Map();

const sdk = await ensureRelease({ websiteRoot, manifest });
await assertEveryGuideIsClassified();

await rm(contentRoot, { recursive: true, force: true });
await mkdir(contentRoot, { recursive: true });
await mkdir(path.join(websiteRoot, "public/runtime"), { recursive: true });
await mkdir(path.join(websiteRoot, "src/generated"), { recursive: true });

const bundles = await buildBundles();
await writeGuides();
await writePackageReadme();
await writeIndex();
await writeChangelog();
await writeMigrations();
const apiCounts = await writeApiReference();
await writeSidebar();
await writeReport({ bundles, apiCounts });

/** A guide added to the SDK must be published or excluded on purpose, never silently skipped. */
async function assertEveryGuideIsClassified() {
  const root = `${git.guidesRoot}/`;
  const present = sdk.list(git.commit, git.guidesRoot);
  const listed = new Set(manifest.guides.map((guide) => `${root}${guide.source}`));
  const problems = [];
  for (const file of listed) {
    if (!present.includes(file)) problems.push(`${file} is listed in publish-manifest.json but absent at ${release.shortCommit}`);
  }
  for (const file of present) {
    const relative = file.slice(root.length);
    if (listed.has(file) || !file.endsWith(".md")) continue;
    if (relative.endsWith("README.md") || relative.startsWith("contributing/")) continue;
    problems.push(`${file} is neither published nor excluded in publish-manifest.json`);
  }
  if (problems.length > 0) throw new Error(`Guide manifest does not match the SDK revision:\n- ${problems.join("\n- ")}`);
}

async function buildBundles() {
  const runtimeOut = path.join(websiteRoot, "public/runtime/apixa.js");
  const validationOut = path.join(websiteRoot, "public/runtime/apixa-validation.js");
  for (const [entry, outfile] of [
    ["dist/index.js", runtimeOut],
    ["dist/validation.js", validationOut],
  ]) {
    await esbuild.build({
      absWorkingDir: websiteRoot,
      entryPoints: [path.join(packageRoot, entry)],
      bundle: true,
      format: "esm",
      platform: "browser",
      minify: true,
      outfile,
      logLevel: "silent",
    });
  }
  return {
    runtime: (await stat(runtimeOut)).size,
    validation: (await stat(validationOut)).size,
  };
}

async function writeGuides() {
  for (const guide of manifest.guides) {
    const sourcePath = `${git.guidesRoot}/${guide.source}`;
    const raw = sdk.show(git.commit, sourcePath);
    const title = firstHeading(raw) ?? guide.slug;
    const body = stripFirstHeading(raw);
    const linked = rewriteMarkdownLinks(body, sourcePath);
    const description = firstParagraph(linked);
    const page = `---
title: ${yaml(title)}
description: ${yaml(description)}
sidebar:
  order: ${guide.order}
---

${linked.trim()}
`;
    await writePage(`${guide.slug}.md`, page);
    guideTitles.set(guide.slug, title);
    published.push({ source: `${sourcePath}@${release.shortCommit}`, route: `/${guide.slug}/` });
  }
}

async function writePackageReadme() {
  const sourcePath = path.join(packageRoot, "README.md");
  const raw = await readFile(sourcePath, "utf8");
  const body = rewriteMarkdownLinks(stripFirstHeading(raw), "README.md");
  const page = `---
title: Package README
description: The README from the published ${release.spec} tarball.
sidebar:
  order: 1
---

This is the README inside the npm package \`${release.spec}\`, generated into the site at build time. Links to guides published here stay on this site. Other relative links open the docs snapshot [${release.shortCommit}](${release.blobBase.replace("/blob/", "/tree/")}).

${body.trim()}
`;
  await writePage("docs/guide.md", page);
  published.push({ source: `npm:${release.spec}/README.md`, route: "/docs/guide/" });
}

async function writeIndex() {
  await writePage(
    "docs/index.md",
    `---
title: Apixa ${release.version}
description: Documentation for Apixa ${release.version}, the current stable release.
sidebar:
  order: 0
---

These pages document **${release.spec}**. Install exactly this release with:

\`\`\`sh
${release.install}
\`\`\`

Everything here is generated from two pinned sources, so it describes ${release.version} and nothing newer:

- the published npm package \`${release.spec}\` (API reference, README, and the browser runtime used by the playground), and
- the guides and changelog in [${git.repository.replace(/^https:\/\/github.com\//, "").replace(/\.git$/, "")} at \`${release.shortCommit}\`](${release.blobBase.replace("/blob/", "/tree/")}).

Start with [Install and choose an entry point](/docs/getting-started/install/), or read the [package README](/docs/guide/) and the [API reference](/docs/reference/). Coming from v2? See [Migrating from v2 to v3](/docs/migrations/v2-to-v3/).
`,
  );
}

async function writeChangelog() {
  const sourcePath = "CHANGELOG.md";
  const raw = sdk.show(git.commit, sourcePath);
  const body = rewriteMarkdownLinks(stripFirstHeading(raw), sourcePath);
  await writePage(
    "changelog.md",
    `---
title: Changelog
description: Release notes from the repository CHANGELOG.md.
---

The text below is \`CHANGELOG.md\` at [${release.shortCommit}](${release.blobBase.replace("/blob/", "/tree/")}), the revision these docs are generated from.

${body.trim()}
`,
  );
  published.push({ source: `${sourcePath}@${release.shortCommit}`, route: "/changelog/" });
}

async function writeMigrations() {
  await writePage(
    "migrations/index.md",
    `---
title: Migrations
description: How to move between Apixa versions, and how to adopt Apixa.
---

Guides:

- [Migrating from v2 to v3](/docs/migrations/v2-to-v3/) lists the breaking changes between Apixa 2 and Apixa 3.
- [Adopt Apixa](/docs/migrations/adopt-apixa/) is for a project that does not use Apixa yet.

Release notes for every version are in the [changelog](/changelog/).
`,
  );
}

async function writeApiReference() {
  const dist = (file) => path.join(packageRoot, "dist", file);
  const counts = await emitReference({
    slugPrefix: "docs/reference",
    entries: [
      ["apixa", dist("index.d.ts"), true],
      ["core", dist("core.d.ts"), false],
      ["mocking", dist("mocking/index.d.ts"), false],
      ["validation", dist("validation.d.ts"), false],
      ["react", dist("react/index.d.ts"), false],
      ["react-advanced", dist("react/advanced.d.ts"), false],
    ],
    options: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      strict: true,
      skipLibCheck: true,
      jsx: ts.JsxEmit.ReactJSX,
    },
    intro: `Generated from the public declarations in the \`${release.spec}\` package. Human notes sit above the generated signature where one was written.`,
  });
  return counts;
}

async function emitReference({ slugPrefix, entries, options, intro }) {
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
title: ${yaml(labelFor(name))}
description: ${yaml(`Public exports of ${labelFor(name)}.`)}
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
      const note = notes[symbol.name];
      const signature = symbol.signatures.map((line) => fence(line)).join("\n\n");
      await writePage(
        `${slugPrefix}/apixa/${slug}.md`,
        `---
title: ${yaml(symbol.name)}
description: ${yaml(note ? firstSentence(note) : `Exported from apixa ${release.version}.`)}
---

Exported from the root \`apixa\` entry (${release.spec}).

${note ? `${note.trim()}\n\n` : "No additional explanation is written for this export. The signature is generated from the public declaration.\n\n"}
${signature || "_No signature text was produced for this export._"}
`,
      );
      symbolLinks.push(`- [${symbol.name}](/${slugPrefix}/apixa/${slug}/)`);
    }
    const unknown = Object.keys(notes).filter((key) => !symbols.some((symbol) => symbol.name === key));
    if (unknown.length > 0) {
      throw new Error(`reference/notes.json explains exports that ${release.spec} does not have: ${unknown.join(", ")}`);
    }
    await writePage(
      `${slugPrefix}/index.md`,
      `---
title: API reference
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
  const sections = ["Getting started", "Features", "Migrations"];
  const items = [
    { label: "Overview", link: "/docs/" },
    { label: "Package README", link: "/docs/guide/" },
  ];
  for (const section of sections) {
    items.push({
      label: section,
      items: manifest.guides
        .filter((guide) => guide.section === section)
        .sort((a, b) => a.order - b.order)
        .map((guide) => ({
          label: guideTitles.get(guide.slug) ?? guide.slug,
          link: `/${guide.slug}/`,
        })),
    });
  }
  items.push({
    label: "API reference",
    items: [
      { label: "Overview", link: "/docs/reference/" },
      { label: "Core", link: "/docs/reference/core/" },
      { label: "Mocking", link: "/docs/reference/mocking/" },
      { label: "Validation", link: "/docs/reference/validation/" },
      { label: "React", link: "/docs/reference/react/" },
      { label: "React advanced", link: "/docs/reference/react-advanced/" },
    ],
  });
  const sidebar = [
    { label: `Apixa ${release.version}`, items },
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
  const publishedRows = published.map((item) => `| \`${item.source}\` | ${item.route} |`).join("\n");
  const linkRows = rewritten
    .map((item) => `| \`${item.from}\` | \`${item.href}\` | ${item.target} |`)
    .join("\n");
  const report = `# Content migration report

Generated by \`scripts/prepare.mjs\`. Not committed. Do not edit the generated Starlight pages by hand.

## Source

| What | Pinned to |
| --- | --- |
| npm package | \`${release.spec}\`, integrity \`${manifest.release.npm.integrity}\` |
| Release commit | \`${git.releaseCommit}\` |
| Guides and changelog | \`${git.commit}\` under \`${git.guidesRoot}/\` |

## Published

| Source | Route |
| --- | --- |
${publishedRows}

API pages are generated as well. Export counts:

\`\`\`json
${JSON.stringify(apiCounts, null, 2)}
\`\`\`

Browser bundles (minified bytes): runtime ${bundles.runtime}, validation ${bundles.validation}.

## Excluded

| Path | Reason |
| --- | --- |
${excluded}

## Links rewritten off the site

Published pages do not keep relative links into unpublished files. Those links point at the pinned commit, so they show the file as it was at ${release.version}.

| Source | Original | Now |
| --- | --- | --- |
${linkRows || "| — | — | — |"}
`;
  await writeFile(path.join(websiteRoot, "CONTENT-REPORT.md"), report);
}

/** Resolves a relative link inside the SDK repository to a site route or to GitHub at the pin. */
function rewriteMarkdownLinks(markdown, fromRepoPath) {
  return markdown.replace(/(!?)\[([^\]]*)\]\(([^)\s]+)([^)]*)\)/g, (full, bang, text, href) => {
    if (/^(https?:|mailto:|#)/.test(href)) return full;
    const [pathPart, hash] = href.split("#");
    if (!pathPart) return full;
    const target = path.posix.normalize(path.posix.join(path.posix.dirname(fromRepoPath), pathPart));
    const relocated = guidePathAtSnapshot(target, git.guidesRoot);
    const label = guideLabelAtSnapshot(text, git.guidesRoot);
    const guide = manifest.guides.find((item) => `${git.guidesRoot}/${item.source}` === relocated);
    if (guide) return `${bang}[${label}](/${guide.slug}/${hash ? `#${hash}` : ""})`;
    const url = `${release.blobBase}/${relocated}${hash ? `#${hash}` : ""}`;
    rewritten.push({ from: fromRepoPath, href, target: url });
    return `${bang}[${label}](${url})`;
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
