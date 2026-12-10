import { deflateSync, Inflate, strFromU8, strToU8, zipSync } from "fflate";
import type { ExampleProject } from "./project";

/** The URL parameter that carries shared playground code. */
export const SHARE_PARAM = "code";

/** Longest encoded value accepted from a URL. */
export const MAX_ENCODED = 32_000;
/** Largest decoded source. Inflating stops as soon as it passes this, so a crafted link cannot exhaust memory. */
export const MAX_SOURCE = 200_000;

/** Compresses code into a URL-safe string. */
export function encodeCode(code: string): string {
  const bytes = deflateSync(strToU8(code), { level: 9 });
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Reverses encodeCode. Returns null for anything that is not a shared snippet or is too large. */
export function decodeCode(value: string): string | null {
  if (value.length > MAX_ENCODED || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const chunks: Uint8Array[] = [];
    let total = 0;
    const inflater = new Inflate((chunk) => {
      total += chunk.length;
      if (total > MAX_SOURCE) throw new RangeError("shared code is too large");
      chunks.push(chunk);
    });
    // Feed small slices so each inflated chunk stays small and the limit trips early.
    for (let start = 0; start < bytes.length; start += 512) {
      inflater.push(bytes.subarray(start, start + 512), start + 512 >= bytes.length);
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.length;
    }
    return strFromU8(out);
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
