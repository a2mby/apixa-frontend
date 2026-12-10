const SITE = "apixa.dev";

/** Open http(s) links to other sites in a new tab. Same-site links stay put. */
export function rehypeExternalLinks() {
  return (tree) => {
    walk(tree);
  };
}

function walk(node) {
  if (!node || typeof node !== "object") return;
  if (node.type === "element" && node.tagName === "a") mark(node);
  for (const child of node.children ?? []) walk(child);
}

function mark(node) {
  const href = node.properties?.href;
  if (typeof href !== "string" || !isExternal(href)) return;
  node.properties.target = "_blank";
  const rel = new Set(
    String(node.properties.rel ?? "")
      .split(/\s+/)
      .filter(Boolean),
  );
  rel.add("noopener");
  rel.add("noreferrer");
  node.properties.rel = [...rel].join(" ");
}

function isExternal(href) {
  if (!/^https?:\/\//i.test(href)) return false;
  try {
    return new URL(href).hostname !== SITE;
  } catch {
    return false;
  }
}
