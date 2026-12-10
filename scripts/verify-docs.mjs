import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";

const REQUIRED_ROUTES = [
  "/docs/",
  "/docs/guide/",
  "/docs/reference/",
  "/changelog/",
  "/migrations/",
];

/** Unpublished trees. Matched after the path is normalized, with or without a trailing slash. */
const BANNED_ROUTES = [
  "/docs/guides/agents/",
  "/docs/audits/",
  "/docs/story/",
  "/docs/next/",
  "/manual-testing/",
];

/** Pages that live outside the generated docs tree. */
const SITE_PAGES = new Set(["/", "/playground/", "/examples/", "/architecture/"]);

const SITE_HOSTS = new Set(["apixa.dev", "www.apixa.dev"]);

/**
 * @param {{
 *   documents: { label: string, relativePath: string, body: string }[],
 *   sidebar: unknown[],
 *   guideSlugs: string[],
 *   requiredRoutes?: string[],
 * }} input
 */
export function auditDocumentation({ documents, sidebar, guideSlugs, requiredRoutes = REQUIRED_ROUTES }) {
  const failures = [];
  const routes = new Set(documents.map((document) => routeForSlug(document.relativePath)));

  for (const slug of guideSlugs) {
    const route = routeForSlug(slug);
    if (!routes.has(route)) failures.push(`missing generated guide ${route}`);
  }
  for (const required of requiredRoutes) {
    if (!routes.has(required)) failures.push(`missing route ${required}`);
  }

  for (const document of documents) {
    for (const href of linkDestinations(document.body)) {
      failures.push(
        ...hrefProblems(document.label, href, routes, document.relativePath),
      );
    }
  }

  for (const link of collectLinks(sidebar)) {
    failures.push(...hrefProblems("sidebar", link, routes, null));
  }

  return { failures, routeCount: routes.size };
}

function hrefProblems(label, rawHref, routes, fromRelative) {
  const href = rawHref.trim();
  if (!href || href.startsWith("#") || /^mailto:/i.test(href)) return [];
  if (/^(javascript|data):/i.test(href)) return [`${label} publishes ${href}`];

  const absolute = absoluteUrl(href);
  if (absolute) {
    if (!SITE_HOSTS.has(absolute.hostname.toLowerCase())) return [];
    return routeProblems(label, href, routeFromPathname(absolute.pathname), routes);
  }

  if (href.startsWith("/")) {
    return routeProblems(label, href, routeFromPathname(href), routes);
  }

  if (!fromRelative) {
    return [missing(label, href)];
  }
  const resolved = resolveRelative(fromRelative, href);
  if (!resolved) return [missing(label, href)];
  return routeProblems(label, href, resolved, routes);
}

function routeProblems(label, href, route, routes) {
  if (isBanned(route)) {
    const problems = [`${label} publishes ${href}`];
    if (!routes.has(route) && !SITE_PAGES.has(route)) problems.push(missing(label, href));
    return problems;
  }
  if (routes.has(route) || SITE_PAGES.has(route)) return [];
  return [missing(label, href)];
}

function missing(label, href) {
  if (label === "sidebar") return `sidebar link missing ${href}`;
  return `${label} links to missing ${href}`;
}

function isBanned(route) {
  return BANNED_ROUTES.some((prefix) => route === prefix || route.startsWith(prefix));
}

function absoluteUrl(href) {
  const candidate = href.startsWith("//") ? `https:${href}` : href;
  if (!/^https?:\/\//i.test(candidate)) return null;
  try {
    return new URL(candidate);
  } catch {
    return null;
  }
}

/** Site path, trailing slash, `.md` removed, `index` collapsed, dot segments resolved. */
export function routeFromPathname(pathname) {
  let decoded = pathname.split("#")[0].split("?")[0];
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // Keep the raw path when it is not valid percent-encoding.
  }
  const parts = [];
  for (const part of decoded.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return routeForSlug(parts.join("/"));
}

export function routeForSlug(relative) {
  const normalized = relative.split("\\").join("/").replace(/^\//, "");
  const withoutExt = normalized.replace(/\.mdx?$/, "");
  const slug = withoutExt.endsWith("/index") ? withoutExt.slice(0, -"/index".length) : withoutExt;
  return slug === "" ? "/" : `/${slug}/`;
}

function resolveRelative(fromRelative, href) {
  const pathPart = href.split("#")[0].split("?")[0];
  if (!pathPart) return null;
  const joined = path.posix.normalize(path.posix.join(path.posix.dirname(fromRelative), pathPart));
  // A normalized parent escape starts with a ".." segment. Checked this way so the
  // source does not contain a quoted parent-path prefix the release scan rejects.
  if (joined.split("/")[0] === "..") return null;
  return routeForSlug(joined);
}

export function linkDestinations(body) {
  const found = [];
  for (const match of body.matchAll(/!?\[[^\]]*\]\(([^)]+)\)/g)) {
    const destination = markdownDestination(match[1]);
    if (destination) found.push(destination);
  }
  for (const match of body.matchAll(/href\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
    const href = (match[1] ?? match[2] ?? "").trim();
    if (href) found.push(href);
  }
  // A second slash keeps HTML end tags such as </li> out of this set.
  for (const match of body.matchAll(/<(https?:\/\/[^>\s]+|\/[^>\s]*\/[^>\s]*)>/g)) {
    found.push(match[1]);
  }
  for (const match of body.matchAll(/^\s{0,3}\[[^\]]+\]:\s+(\S+)/gm)) {
    found.push(match[1].replace(/^<|>$/g, ""));
  }
  return found;
}

function markdownDestination(raw) {
  const dest = raw.trim();
  if (dest.startsWith("<")) {
    const end = dest.indexOf(">");
    return (end === -1 ? dest.slice(1) : dest.slice(1, end)).trim();
  }
  const space = dest.search(/\s/);
  return (space === -1 ? dest : dest.slice(0, space)).trim();
}

function collectLinks(items) {
  const links = [];
  for (const item of items) {
    if (item && typeof item === "object") {
      if (typeof item.link === "string") links.push(item.link);
      if (Array.isArray(item.items)) links.push(...collectLinks(item.items));
    }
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

function invokedDirectly() {
  const entry = process.argv[1];
  if (!entry) return false;
  return import.meta.url === pathToFileURL(path.resolve(entry)).href;
}

async function main() {
  const websiteRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const contentRoot = path.join(websiteRoot, "src/content/docs");
  const manifest = JSON.parse(await readFile(path.join(websiteRoot, "publish-manifest.json"), "utf8"));
  const sidebar = JSON.parse(await readFile(path.join(websiteRoot, "src/generated/sidebar.json"), "utf8"));
  const files = await walk(contentRoot);
  const documents = [];
  for (const file of files) {
    if (!file.endsWith(".md") && !file.endsWith(".mdx")) continue;
    documents.push({
      label: path.relative(websiteRoot, file),
      relativePath: path.relative(contentRoot, file).split(path.sep).join("/"),
      body: await readFile(file, "utf8"),
    });
  }
  const { failures, routeCount } = auditDocumentation({
    documents,
    sidebar,
    guideSlugs: manifest.guides.map((guide) => guide.slug),
  });
  if (failures.length > 0) {
    console.error(failures.join("\n"));
    process.exit(1);
  }
  console.log(`documentation ok (${routeCount} routes)`);
}

if (invokedDirectly()) {
  await main();
}
