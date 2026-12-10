/**
 * Resolves a site path such as `/docs/` for code that navigates or fetches from JavaScript.
 * On the normal site it returns the path unchanged. A static copy served under an unknown
 * prefix sets `<meta name="apixa-root" content="../">`; paths then resolve against that root
 * and directory paths point at their `index.html`.
 */
export function siteUrl(path: string): string {
  if (typeof document === "undefined" || !path.startsWith("/")) return path;
  const root = document.querySelector<HTMLMetaElement>('meta[name="apixa-root"]')?.content;
  if (!root) return path;
  const [pathname, hash] = path.split("#", 2);
  const file = pathname.endsWith("/") ? `${pathname}index.html` : pathname;
  const url = new URL(root + file.slice(1), document.baseURI);
  if (hash !== undefined) url.hash = hash;
  return url.href;
}
