export const PLAYGROUND_MESSAGE = "apixa-playground";

export interface PlaygroundMessage {
  source: typeof PLAYGROUND_MESSAGE;
  id: number;
  ok: boolean;
  result?: unknown;
  trace?: unknown;
  operations?: unknown;
  logs?: string[];
  /** How many lines were logged before the list was capped. */
  logTotal?: number;
  error?: string;
}

const MAX_TEXT = 20_000;

export function parsePlaygroundMessage(data: unknown, id: number): PlaygroundMessage | null {
  if (!data || typeof data !== "object") return null;
  const message = data as Record<string, unknown>;
  if (message.source !== PLAYGROUND_MESSAGE || message.id !== id) return null;
  if (typeof message.ok !== "boolean") return null;
  if (message.logs !== undefined && !Array.isArray(message.logs)) return null;
  if (message.error !== undefined && typeof message.error !== "string") return null;
  return {
    source: PLAYGROUND_MESSAGE,
    id,
    ok: message.ok,
    result: message.result === undefined ? undefined : clipUnknown(message.result),
    trace: message.trace === undefined ? undefined : clipUnknown(message.trace),
    operations: message.operations === undefined ? undefined : clipUnknown(message.operations),
    logs: Array.isArray(message.logs)
      ? message.logs
          .filter((line): line is string => typeof line === "string")
          .slice(0, 100)
          .map(clip)
      : undefined,
    logTotal: Array.isArray(message.logs) ? message.logs.length : undefined,
    error: typeof message.error === "string" ? clip(message.error) : undefined,
  };
}

export function rewriteApixaImports(code: string): string {
  return code
    .replaceAll('from "apixa/validation"', 'from "apixa-validation:"')
    .replaceAll("from 'apixa/validation'", 'from "apixa-validation:"')
    .replaceAll('from "apixa"', 'from "apixa-runtime:"')
    .replaceAll("from 'apixa'", 'from "apixa-runtime:"');
}

export function frameDocument(runtimeSource: string, userJs: string, id: number): string {
  const runtime = jsString(runtimeSource);
  const user = jsString(userJs);
  return `<!doctype html>
<html><head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob:; connect-src 'none'; img-src 'none'; style-src 'none'; font-src 'none'; form-action 'none'; base-uri 'none'">
</head><body>
<script type="module">
const logs = [];
const write = console.log.bind(console);
console.log = (...args) => {
  logs.push(args.map((value) => {
    try { return typeof value === "string" ? value : JSON.stringify(value); }
    catch { return String(value); }
  }).join(" "));
  write(...args);
};
const runtimeUrl = URL.createObjectURL(new Blob([${runtime}], { type: "text/javascript" }));
const userSource = ${user}.replaceAll("apixa-runtime:", runtimeUrl);
const userUrl = URL.createObjectURL(new Blob([userSource], { type: "text/javascript" }));
const send = (payload) => parent.postMessage(Object.assign({ source: ${jsString(PLAYGROUND_MESSAGE)}, id: ${id} }, payload), "*");
try {
  const mod = await import(userUrl);
  send({ ok: true, result: mod.result, trace: mod.trace, operations: mod.operations, logs });
} catch (error) {
  send({ ok: false, error: error && error.stack ? error.stack : String(error), logs });
}
</script>
</body></html>`;
}

function jsString(value: string): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

function clip(value: string): string {
  return value.length > MAX_TEXT ? `${value.slice(0, MAX_TEXT)}…` : value;
}

/** A value too large to show in full: the start of its pretty-printed JSON. */
export interface ClippedValue {
  clipped: true;
  text: string;
  length: number;
}

export function isClipped(value: unknown): value is ClippedValue {
  return (
    !!value && typeof value === "object" && (value as ClippedValue).clipped === true &&
    typeof (value as ClippedValue).text === "string"
  );
}

// postMessage carries BigInt, but JSON does not.
const bigintSafe = (_key: string, item: unknown) => (typeof item === "bigint" ? `${item}n` : item);

function clipUnknown(value: unknown): unknown {
  try {
    const text = JSON.stringify(value, bigintSafe, 2);
    if (text == null) return value;
    if (text.length > MAX_TEXT) {
      return { clipped: true, text: text.slice(0, MAX_TEXT), length: text.length } satisfies ClippedValue;
    }
    return JSON.parse(text) as unknown;
  } catch {
    return clip(String(value));
  }
}
