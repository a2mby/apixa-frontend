import { deflateSync, inflateSync, strFromU8, strToU8, zipSync } from "fflate";
import type { ExampleProject } from "./project";

/** The URL parameter that carries shared playground code. */
export const SHARE_PARAM = "code";

/** Compresses code into a URL-safe string. */
export function encodeCode(code: string): string {
  const bytes = deflateSync(strToU8(code), { level: 9 });
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Reverses encodeCode. Returns null for anything that is not a shared snippet. */
export function decodeCode(value: string): string | null {
  try {
    const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return strFromU8(inflateSync(bytes));
  } catch {
    return null;
  }
}

/** A link to the playground that opens this example with this code. */
export function shareUrl(location: Pick<Location, "href">, exampleId: string, code: string): string {
  const url = new URL(location.href);
  url.searchParams.set(SHARE_PARAM, encodeCode(code));
  url.hash = exampleId;
  return url.toString();
}

/** A .zip of the project, with every file inside one folder. */
export function projectZip(project: ExampleProject): Uint8Array {
  const entries: Record<string, Uint8Array> = {};
  for (const [path, text] of Object.entries(project.files)) entries[`${project.name}/${path}`] = strToU8(text);
  return zipSync(entries, { level: 6 });
}
