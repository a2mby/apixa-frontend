import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Runs after scripts/prepare.mjs. prepare deletes src/content/docs and rewrites the sidebar.
// Pages authored in local-docs/ are copied in afterwards and must not replace an SDK guide.
const websiteRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const localRoot = path.join(websiteRoot, "local-docs");
const contentRoot = path.join(websiteRoot, "src/content/docs");
const generatedSidebar = path.join(websiteRoot, "src/generated/sidebar.json");

const pages = await collectMarkdown(localRoot);
const collisions = [];
for (const source of pages) {
  const relative = path.relative(localRoot, source);
  if (await exists(path.join(contentRoot, relative))) collisions.push(relative);
}
if (collisions.length > 0) {
  throw new Error(`Refusing to overwrite generated docs:\n- ${collisions.join("\n- ")}`);
}
for (const source of pages) {
  const relative = path.relative(localRoot, source);
  const destination = path.join(contentRoot, relative);
  await mkdir(path.dirname(destination), { recursive: true });
  await copyFile(source, destination);
}

await insertSidebarGroups();
await appendAssistantsNote();
console.log(`local docs: copied ${pages.length} page(s)`);

async function collectMarkdown(directory) {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (isEnoent(error)) return [];
    throw error;
  }
  const files = [];
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await collectMarkdown(full)));
    else if (entry.isFile() && entry.name.endsWith(".md")) files.push(full);
  }
  return files;
}

async function exists(file) {
  try {
    await readFile(file);
    return true;
  } catch (error) {
    if (isEnoent(error)) return false;
    throw error;
  }
}

async function insertSidebarGroups() {
  const sidebarFile = path.join(localRoot, "sidebar.json");
  let raw;
  try {
    raw = await readFile(sidebarFile, "utf8");
  } catch (error) {
    if (isEnoent(error)) return;
    throw error;
  }
  const groups = JSON.parse(raw).insertBeforeChangelog ?? [];
  if (!Array.isArray(groups) || groups.length === 0) return;
  const sidebar = JSON.parse(await readFile(generatedSidebar, "utf8"));
  const changelog = sidebar.findIndex((entry) => entry && entry.label === "Changelog");
  if (changelog === -1) sidebar.push(...groups);
  else sidebar.splice(changelog, 0, ...groups);
  await writeFile(generatedSidebar, `${JSON.stringify(sidebar, null, 2)}\n`);
}

async function appendAssistantsNote() {
  const indexPath = path.join(contentRoot, "docs/index.md");
  let current;
  try {
    current = await readFile(indexPath, "utf8");
  } catch (error) {
    if (isEnoent(error)) return;
    throw error;
  }
  const paragraph =
    "Skills are optional. Ordinary SDK users do not need them. See [AI coding assistants](/docs/assistants/).";
  if (current.includes(paragraph)) return;
  await writeFile(indexPath, `${current.trimEnd()}\n\n${paragraph}\n`);
}

function isEnoent(error) {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === "ENOENT");
}
