import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const websiteRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const contentRoot = path.join(websiteRoot, "src/content/docs");
const manifest = JSON.parse(
  await readFile(path.join(websiteRoot, "publish-manifest.json"), "utf8"),
);
const sidebar = JSON.parse(
  await readFile(path.join(websiteRoot, "src/generated/sidebar.json"), "utf8"),
);

const files = await walk(contentRoot);
const text = new Map();
for (const file of files) {
  text.set(file, await readFile(file, "utf8"));
}
const routes = new Set(
  files
    .filter((file) => file.endsWith(".md"))
    .map((file) => {
      const relative = path.relative(contentRoot, file).replace(/\.md$/, "");
      const slug = relative.endsWith("/index") ? relative.slice(0, -"/index".length) : relative;
      return `/${slug}/`;
    }),
);

const failures = [];
for (const guide of manifest.guides) {
  const route = `/${guide.slug}/`;
  if (!routes.has(route)) failures.push(`missing generated guide ${route}`);
}
for (const required of [
  "/docs/",
  "/docs/guide/",
  "/docs/reference/",
  "/changelog/",
  "/migrations/",
]) {
  if (!routes.has(required)) failures.push(`missing route ${required}`);
}

const bannedRoutes = [
  "/docs/guides/agents/",
  "/docs/audits/",
  "/docs/story/",
  "/docs/next/",
  "/manual-testing/",
];
for (const [file, body] of text) {
  for (const match of body.matchAll(/\[[^\]]*\]\((\/[^)]+)\)/g)) {
    const href = match[1].split("#")[0];
    if (!href.endsWith("/")) continue;
    if (bannedRoutes.some((route) => href.startsWith(route))) {
      failures.push(`${path.relative(websiteRoot, file)} publishes ${href}`);
    }
    if (
      !routes.has(href) &&
      !href.startsWith("/playground") &&
      !href.startsWith("/examples") &&
      !href.startsWith("/architecture")
    ) {
      failures.push(`${path.relative(websiteRoot, file)} links to missing ${href}`);
    }
  }
}

for (const link of collectLinks(sidebar)) {
  if (!routes.has(link)) failures.push(`sidebar link missing ${link}`);
}

if (failures.length > 0) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log(`documentation ok (${routes.size} routes)`);

function collectLinks(items) {
  const links = [];
  for (const item of items) {
    if (item.link) links.push(item.link);
    if (item.items) links.push(...collectLinks(item.items));
  }
  return links;
}

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(full)));
    else files.push(full);
  }
  return files;
}
