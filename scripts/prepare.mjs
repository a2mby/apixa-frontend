import { mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import esbuild from "esbuild";
import ts from "typescript";
import {
  apiCoverageDocument,
  isPublicExportName,
  planApiEntries,
  sanitizeTypeText,
} from "./lib/api-entries.mjs";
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
const api = await writeApiReference();
await writeSidebar(api.entries);
await writeReport({ bundles, apiCounts: api.counts });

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
  const installed = JSON.parse(await readFile(path.join(packageRoot, "package.json"), "utf8"));
  const exclusions = await readApiExclusions();
  const planned = planApiEntries(installed, exclusions);
  const options = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    strict: true,
    skipLibCheck: true,
    jsx: ts.JsxEmit.ReactJSX,
  };
  const active = planned.filter((entry) => !entry.excluded);
  const program = ts.createProgram(
    active.map((entry) => path.join(packageRoot, entry.typesPath)),
    options,
  );
  const checker = program.getTypeChecker();
  const counts = {};
  const uncertain = [];
  const intro = `Generated from the public declarations in the \`${release.spec}\` package. Human notes sit above the generated signature where one was written.`;

  const root = active.find((entry) => entry.root);
  const rootSymbols = root ? loadExports(program, checker, path.join(packageRoot, root.typesPath), uncertain, root) : [];
  if (root) {
    counts[root.exportKey] = rootSymbols.length;
    await writeRootSymbolPages(root, rootSymbols);
  }
  const known = new Set(rootSymbols.map((symbol) => symbol.name));
  const unknown = Object.keys(notes).filter((key) => !known.has(key));
  if (unknown.length > 0) {
    throw new Error(`reference/notes.json explains exports that ${release.spec} does not have: ${unknown.join(", ")}`);
  }

  for (const entry of active) {
    if (entry.root) continue;
    const symbols = loadExports(program, checker, path.join(packageRoot, entry.typesPath), uncertain, entry);
    counts[entry.exportKey] = symbols.length;
    const page = symbols.length === 0 ? await zeroExportPage(entry) : entryPage(entry, symbols);
    await writePage(`${entry.slug}.md`, page);
  }
  for (const entry of planned) {
    if (entry.excluded) counts[entry.exportKey] = 0;
  }

  await writePage("docs/reference/index.md", overviewPage(rootSymbols, active, counts, intro));
  const coverage = apiCoverageDocument(installed, exclusions, counts);
  await writeFile(
    path.join(websiteRoot, "src/generated/api-coverage.json"),
    `${JSON.stringify(coverage, null, 2)}\n`,
  );
  if (uncertain.length > 0) {
    console.warn(`API signatures without a resolved type body:\n- ${uncertain.join("\n- ")}`);
  }
  return {
    counts: Object.fromEntries(planned.map((entry) => [entry.specifier, counts[entry.exportKey] ?? 0])),
    entries: planned,
  };
}

async function readApiExclusions() {
  try {
    return JSON.parse(await readFile(path.join(websiteRoot, "reference/api-exclusions.json"), "utf8"));
  } catch (error) {
    if (error && error.code === "ENOENT") return {};
    throw error;
  }
}

function overviewPage(rootSymbols, entries, counts, intro) {
  const symbolLinks = rootSymbols.map((symbol) => `- [${symbol.name}](/docs/reference/apixa/${symbol.slug}/)`);
  const entryLinks = entries
    .filter((entry) => !entry.root)
    .map((entry) => {
      const count = counts[entry.exportKey] ?? 0;
      const detail = count === 0 ? "side effect, no named exports" : `${count} exports`;
      return `- [${entry.specifier}](/${entry.slug}/) (${detail})`;
    });
  return `---
title: API reference
description: Public entry points and root exports of ${release.spec}.
sidebar:
  order: 0
---

${intro}

Import the root entry as \`${release.package}\`.

## Root exports

${symbolLinks.join("\n")}

## Other public entries

${entryLinks.join("\n")}
`;
}

async function writeRootSymbolPages(entry, symbols) {
  for (const symbol of symbols) {
    const note = notes[symbol.name];
    const signature = symbol.signatures.map((line) => fence(line)).join("\n\n");
    await writePage(
      `${entry.slug}/${symbol.slug}.md`,
      `---
title: ${yaml(symbol.name)}
description: ${yaml(note ? firstSentence(note) : `Exported from apixa ${release.version}.`)}
---

Exported from the root \`${release.package}\` entry (${release.spec}).

${note ? `${note.trim()}\n\n` : "No additional explanation is written for this export. The signature is generated from the public declaration.\n\n"}${signature || "_No signature text was produced for this export._"}
`,
    );
  }
}

function entryPage(entry, symbols) {
  const blocks = symbols
    .map((symbol) => {
      const signature = symbol.signatures.map((line) => fence(line)).join("\n\n");
      return `## \`${symbol.name}\`\n\n**Kind:** ${symbol.kind}\n\n${signature || "_No signature text was produced for this export._"}`;
    })
    .join("\n\n");
  return `---
title: ${yaml(entry.specifier)}
description: ${yaml(`Public exports of ${entry.specifier}.`)}
---

Generated from the public declarations in the \`${release.spec}\` package.

Import this entry as \`${entry.specifier}\`.

${blocks}
`;
}

async function zeroExportPage(entry) {
  const body = await zeroExportBody(entry);
  return `---
title: ${yaml(entry.specifier)}
description: ${yaml(`Side-effect entry ${entry.specifier} with no named exports.`)}
---

${body}
`;
}

async function zeroExportBody(entry) {
  const runtimeRelative = entry.importPath?.replace(/^\.\//, "") ?? "";
  const runtimeText = runtimeRelative
    ? await readFile(path.join(packageRoot, runtimeRelative), "utf8")
    : "";
  const terminal = await terminalDeclaration(entry.typesPath);
  const paragraphs = [
    `Import this entry as \`${entry.specifier}\`.`,
    "This entry has no named exports. Import it for its side effect. There is no export list.",
  ];
  if (runtimeText.includes("registerMockDatasetLoader(loadDatasetRecords)")) {
    paragraphs.push(
      `\`${runtimeRelative}\` calls \`registerMockDatasetLoader(loadDatasetRecords)\`.`,
    );
    const registerDoc = await functionDoc("registerMockDatasetLoader");
    const loadDoc = await functionDoc("loadDatasetRecords");
    if (registerDoc) {
      paragraphs.push(`The installed declaration of \`registerMockDatasetLoader\` says: ${registerDoc}`);
    }
    if (loadDoc) {
      paragraphs.push(`The installed declaration of \`loadDatasetRecords\` says: ${loadDoc}`);
    }
  } else if (runtimeText.trim()) {
    paragraphs.push(`Runtime module \`${runtimeRelative}\`:\n\n\`\`\`js\n${runtimeText.trim()}\n\`\`\``);
  }
  paragraphs.push(
    `Resolved declaration (\`${terminal.relative}\`):\n\n\`\`\`ts\n${terminal.text.trim()}\n\`\`\``,
  );
  return paragraphs.join("\n\n");
}

async function terminalDeclaration(relativeTypesPath) {
  let current = path.resolve(packageRoot, relativeTypesPath);
  const seen = new Set();
  for (let hop = 0; hop < 8; hop += 1) {
    if (seen.has(current)) break;
    seen.add(current);
    const text = await readFile(current, "utf8");
    const star = text.trim().match(/^export\s+\*\s+from\s+["']([^"']+)["'];?$/);
    if (!star) return { relative: path.relative(packageRoot, current), text };
    current = await resolveDeclarationFile(path.dirname(current), star[1]);
  }
  const text = await readFile(current, "utf8");
  return { relative: path.relative(packageRoot, current), text };
}

async function resolveDeclarationFile(directory, specifier) {
  const base = path.resolve(directory, specifier);
  const candidates = [base];
  if (base.endsWith(".js")) candidates.push(base.replace(/\.js$/, ".d.ts"));
  if (!base.endsWith(".d.ts") && !base.endsWith(".js")) {
    candidates.push(`${base}.d.ts`, path.join(base, "index.d.ts"));
  }
  for (const candidate of candidates) {
    try {
      await stat(candidate);
      return candidate;
    } catch {
      // The next candidate may be the emitted declaration.
    }
  }
  throw new Error(`Cannot resolve declaration ${specifier} from ${directory}`);
}

async function functionDoc(functionName) {
  const root = path.join(packageRoot, "dist", "types");
  const files = await walkFiles(root);
  const pattern = new RegExp(`export declare function ${functionName}\\b`);
  for (const file of files) {
    const text = await readFile(file, "utf8");
    const index = text.search(pattern);
    if (index === -1) continue;
    return jsDocBefore(text, index);
  }
  return null;
}

function jsDocBefore(text, index) {
  const before = text.slice(0, index);
  const end = before.lastIndexOf("*/");
  if (end === -1 || !/^\s*$/.test(before.slice(end + 2))) return null;
  const start = before.lastIndexOf("/**", end);
  if (start === -1) return null;
  return before
    .slice(start + 3, end)
    .replace(/^\s*\*\s?/gm, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function walkFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await walkFiles(full)));
    else files.push(full);
  }
  return files;
}

function loadExports(program, checker, file, uncertain, entry) {
  const resolved = path.resolve(file);
  const source =
    program.getSourceFile(resolved) ??
    program.getSourceFile(file) ??
    program.getSourceFiles().find((item) => path.resolve(item.fileName) === resolved);
  if (!source) throw new Error(`TypeScript did not load ${file}`);
  const moduleSymbol = checker.getSymbolAtLocation(source);
  if (!moduleSymbol) return [];
  const usedSlugs = new Set();
  return checker
    .getExportsOfModule(moduleSymbol)
    .map((symbol) => describeExport(checker, symbol))
    .filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((symbol) => {
      if (symbol.uncertain) uncertain.push(`${entry.specifier} ${symbol.name}`);
      let slug = symbol.name;
      if (usedSlugs.has(slug.toLowerCase())) slug = `${symbol.name}-2`;
      usedSlugs.add(slug.toLowerCase());
      return { ...symbol, slug };
    });
}

function describeExport(checker, symbol) {
  const name = symbol.getName();
  if (!isPublicExportName(name)) return null;
  try {
    const resolved = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
    const declarations = resolved.getDeclarations() ?? [];
    const location = declarations[0] ?? symbol.valueDeclaration;
    const kind = kindOf(resolved);
    const signatures = [];
    let uncertain = false;
    const written = signaturesFromDeclarations(name, declarations);
    if (written.length > 0) {
      signatures.push(...written);
    } else if (!location) {
      uncertain = true;
      signatures.push(`${name} /* ${kind} */`);
    } else {
      const type = checker.getTypeOfSymbolAtLocation(resolved, location);
      const flags = ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.UseAliasDefinedOutsideCurrentScope;
      const calls = type.getCallSignatures();
      if (calls.length > 0) {
        pushCallableSignatures(signatures, name, "function", calls, (call) =>
          checker.signatureToString(call, location, flags),
        );
      } else {
        const constructs = type.getConstructSignatures();
        const printed = sanitizeTypeText(checker.typeToString(type, location, flags));
        if (constructs.length > 0 && (kind === "class" || printed === `typeof ${name}`)) {
          pushCallableSignatures(signatures, name, "new", constructs, (call) =>
            checker.signatureToString(call, location, flags),
          );
        } else if (printed !== "any" && printed !== "error") {
          signatures.push(boundSignature(sanitizeTypeText(`${name}: ${printed}`)));
        } else {
          uncertain = true;
          signatures.push(`${name} /* ${kind} */`);
        }
      }
    }
    return { name, kind, signatures: signatures.map((line) => guardFence(sanitizeTypeText(line))), uncertain };
  } catch {
    return { name, kind: "export", signatures: [`${name} /* signature unavailable */`], uncertain: true };
  }
}

function signaturesFromDeclarations(name, declarations) {
  const functions = [];
  const classes = [];
  for (const declaration of declarations) {
    const source = declaration.getSourceFile();
    if (
      ts.isFunctionDeclaration(declaration) ||
      ts.isMethodSignature(declaration) ||
      ts.isMethodDeclaration(declaration)
    ) {
      functions.push(formatFunctionLike(name, declaration, source));
    } else if (ts.isClassDeclaration(declaration)) {
      classes.push(formatClass(name, declaration, source));
    }
  }
  if (functions.length > 0) return functions.slice(0, 12);
  if (classes.length > 0) return classes;
  const structural = structuralSignature(name, declarations);
  return structural ? [structural] : [];
}

function formatFunctionLike(name, declaration, source) {
  const params = declaration.typeParameters?.length
    ? `<${declaration.typeParameters.map((param) => param.getText(source)).join(", ")}>`
    : "";
  const args = declaration.parameters.map((param) => param.getText(source)).join(", ");
  const ret = declaration.type ? `: ${declaration.type.getText(source)}` : "";
  return `function ${name}${params}(${args})${ret}`;
}

function formatClass(name, declaration, source) {
  const text = source.text.slice(declaration.getStart(source, false), declaration.getEnd()).trim();
  const withoutExport = text.replace(/^export\s+(declare\s+)?/, "");
  return withoutExport.replace(/^class\s+[A-Za-z0-9_$]+/, `class ${name}`);
}

function pushCallableSignatures(signatures, name, keyword, items, format) {
  for (const item of items.slice(0, 12)) {
    signatures.push(boundSignature(formatCallable(keyword, name, format(item))));
  }
  if (items.length > 12) signatures.push(`/* ${items.length - 12} more signatures */`);
}

function boundSignature(text) {
  if (text.length <= 20000) return text;
  return `${text.slice(0, 20000)}…`;
}

function formatCallable(keyword, name, text) {
  const body = sanitizeTypeText(text).trim();
  if (body.startsWith("<") || body.startsWith("(")) return `${keyword} ${name}${body}`;
  return body;
}

function structuralSignature(name, declarations) {
  for (const declaration of declarations) {
    const source = declaration.getSourceFile();
    if (ts.isTypeAliasDeclaration(declaration)) {
      const params = declaration.typeParameters?.length
        ? `<${declaration.typeParameters.map((param) => param.getText(source)).join(", ")}>`
        : "";
      return `type ${name}${params} = ${declaration.type.getText(source)}`;
    }
    if (ts.isInterfaceDeclaration(declaration)) {
      const params = declaration.typeParameters?.length
        ? `<${declaration.typeParameters.map((param) => param.getText(source)).join(", ")}>`
        : "";
      const heritage = declaration.heritageClauses?.map((clause) => clause.getText(source)).join(" ") ?? "";
      const body = declaration.members.map((member) => indentTypeLines(member.getText(source))).join("\n");
      return `interface ${name}${params}${heritage ? ` ${heritage}` : ""} {\n${body}\n}`;
    }
    if (ts.isEnumDeclaration(declaration)) {
      const body = declaration.members.map((member) => indentTypeLines(member.getText(source))).join("\n");
      return `enum ${name} {\n${body}\n}`;
    }
    if (ts.isVariableDeclaration(declaration) && declaration.type) {
      return `${name}: ${declaration.type.getText(source)}`;
    }
  }
  return null;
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
  if (flags & (ts.SymbolFlags.ValueModule | ts.SymbolFlags.NamespaceModule)) return "namespace";
  return "export";
}

function indentTypeLines(text) {
  const lines = text.replace(/^\n+|\n+$/g, "").split("\n");
  const pad = lines.reduce((min, line) => {
    if (!line.trim()) return min;
    return Math.min(min, line.match(/^\s*/)[0].length);
  }, Number.POSITIVE_INFINITY);
  const base = Number.isFinite(pad) ? pad : 0;
  return lines.map((line) => (line.trim() ? `    ${line.slice(base)}` : "")).join("\n");
}

function guardFence(text) {
  return String(text).replaceAll("```", "'''");
}

function writeSidebar(entries) {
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
      ...entries
        .filter((entry) => !entry.excluded && !entry.root)
        .map((entry) => ({ label: entry.sidebarLabel, link: `/${entry.slug}/` })),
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
