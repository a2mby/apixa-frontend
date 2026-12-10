import { motion, useReducedMotion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ExampleMeta } from "../../examples/catalog";
import {
  frameDocument,
  parsePlaygroundMessage,
  rewriteApixaImports,
  type PlaygroundMessage,
} from "../playground/messages";
import { useDarkTheme } from "../playground/use-theme";

interface Props {
  examples: ExampleMeta[];
  sources: Record<string, string>;
  initialId?: string;
}

type EditorModule = {
  View: typeof import("@uiw/react-codemirror").default;
  javascript: typeof import("@codemirror/lang-javascript").javascript;
};

export default function Playground({ examples, sources, initialId }: Props) {
  const runnable = examples.filter((example) => example.browser);
  const starting = runnable.find((example) => example.id === initialId) ?? runnable[0];
  const [channel, setChannel] = useState(starting?.channel ?? "next");
  const [exampleId, setExampleId] = useState(starting?.id ?? "");
  const visible = runnable.filter((example) => example.channel === channel);
  const selected = visible.find((example) => example.id === exampleId) ?? visible[0];
  const original = selected ? (sources[selected.file] ?? "") : "";
  const [code, setCode] = useState(original);
  const [expanded, setExpanded] = useState(false);
  const [output, setOutput] = useState<PlaygroundMessage | null>(null);
  const [running, setRunning] = useState(false);
  const [sandpackCode, setSandpackCode] = useState<string | null>(null);
  const [bundle, setBundle] = useState<string | null>(null);
  const [SandpackView, setSandpackView] = useState<
    typeof import("@codesandbox/sandpack-react").Sandpack | null
  >(null);
  const [editor, setEditor] = useState<EditorModule | null>(null);
  const [narrow, setNarrow] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const runId = useRef(0);
  const reduce = useReducedMotion();
  const dark = useDarkTheme();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCode(original);
    setOutput(null);
    setSandpackCode(null);
    setBundle(null);
  }, [original]);

  useEffect(() => {
    const query = window.matchMedia("(max-width: 800px)");
    const apply = () => setNarrow(query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);

  useEffect(() => {
    if (narrow) return;
    let cancel = false;
    void Promise.all([import("@uiw/react-codemirror"), import("@codemirror/lang-javascript")]).then(
      ([view, lang]) => {
        if (!cancel) setEditor({ View: view.default, javascript: lang.javascript });
      },
    );
    return () => {
      cancel = true;
    };
  }, [narrow]);

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (event.source !== frame.current?.contentWindow) return;
      if (event.origin !== "null") return;
      const message = parsePlaygroundMessage(event.data, runId.current);
      if (!message) return;
      setOutput(message);
      setRunning(false);
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  const height = expanded ? "70vh" : "320px";
  const status = useMemo(() => {
    if (!selected) return "No browser example is available.";
    if (running) return "Running";
    if (!output) return "Not run yet";
    return output.ok ? "Finished" : "Failed";
  }, [output, running, selected]);

  async function run() {
    if (!selected || !frame.current) return;
    const id = ++runId.current;
    setRunning(true);
    setOutput(null);
    const runtime =
      selected.channel === "next" ? "/runtime/apixa-next.js" : "/runtime/apixa-stable.js";
    try {
      const response = await fetch(runtime);
      if (!response.ok) throw new Error(`The ${selected.channel} bundle did not load.`);
      const { transform } = await import("sucrase");
      const js = transform(rewriteApixaImports(code), {
        transforms: ["typescript"],
        disableESTransforms: true,
      }).code;
      frame.current.srcdoc = frameDocument(await response.text(), js, id);
      window.setTimeout(() => {
        if (runId.current !== id) return;
        setRunning(false);
        setOutput({
          source: "apixa-playground",
          id,
          ok: false,
          error: "The example did not finish within 15 seconds.",
        });
      }, 15_000);
    } catch (error) {
      setRunning(false);
      setOutput({
        source: "apixa-playground",
        id,
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  async function openSandpack() {
    if (!selected) return;
    const runtime =
      selected.channel === "next" ? "/runtime/apixa-next.js" : "/runtime/apixa-stable.js";
    const loaded = await import("@codesandbox/sandpack-react");
    setSandpackView(() => loaded.Sandpack);
    const response = await fetch(runtime);
    if (!response.ok) {
      setOutput({
        source: "apixa-playground",
        id: runId.current,
        ok: false,
        error: "The browser bundle could not be loaded for Sandpack.",
      });
      return;
    }
    setBundle(await response.text());
    setSandpackCode(
      code
        .replaceAll('from "apixa/validation"', 'from "./validation.js"')
        .replaceAll('from "apixa"', 'from "./runtime.js"'),
    );
  }

  return (
    <div>
      <div className="controls">
        <label>
          Version
          <select
            value={channel}
            onChange={(event) => {
              const next = event.target.value as "next" | "stable";
              setChannel(next);
              const first = runnable.find((example) => example.channel === next);
              setExampleId(first?.id ?? "");
            }}
          >
            <option value="next">Next 3.0.0-rc.1 (not on npm)</option>
            <option value="stable">Stable 2.0.0</option>
          </select>
        </label>
        <label>
          Example
          <select value={selected?.id ?? ""} onChange={(event) => setExampleId(event.target.value)}>
            {visible.map((example) => (
              <option key={example.id} value={example.id}>
                {example.title}
              </option>
            ))}
          </select>
        </label>
        <button className="button" type="button" onClick={() => void run()} disabled={!selected || running}>
          Run
        </button>
        <button className="button-secondary" type="button" onClick={() => setCode(original)}>
          Reset
        </button>
        <button
          className="button-secondary"
          type="button"
          onClick={() => {
            void copy(code).then(() => {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1600);
            });
          }}
        >
          {copied ? "Copied" : "Copy"}
        </button>
        <button
          className="button-secondary"
          type="button"
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? "Shrink editor" : "Expand editor"}
        </button>
        <button className="button-secondary" type="button" onClick={() => void openSandpack()}>
          Run in Sandpack
        </button>
      </div>
      <p>{selected?.description}</p>
      <div className="playground">
        {narrow || !editor ? (
          <textarea
            className="editor"
            aria-label="Example editor"
            value={code}
            spellCheck={false}
            style={{ minHeight: height }}
            onChange={(event) => setCode(event.target.value)}
          />
        ) : (
          <editor.View
            value={code}
            height={height}
            theme={dark ? "dark" : "light"}
            extensions={[editor.javascript({ typescript: true })]}
            onChange={setCode}
            aria-label="Example editor"
          />
        )}
        <motion.div
          className="output"
          initial={false}
          animate={reduce ? undefined : { opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: "easeOut" }}
        >
          <h2>Output</h2>
          <p>
            Status: <span id="run-status">{status}</span>
          </p>
          {output?.error ? <p className="error">{output.error}</p> : null}
          <h3>Result</h3>
          <pre id="run-result">{output?.ok ? format(output.result) : "—"}</pre>
          <h3>Operations</h3>
          <pre id="run-operations">
            {output?.ok && output.operations ? format(output.operations) : "—"}
          </pre>
          <h3>Request trace</h3>
          <pre id="run-trace">
            {output?.ok
              ? output.trace
                ? format(output.trace)
                : "This example did not record a transport. Inline mocks do not send HTTP."
              : "—"}
          </pre>
          <h3>Console</h3>
          <pre>{output?.logs?.join("\n") || "—"}</pre>
        </motion.div>
      </div>
      <iframe
        title="Example runner"
        ref={frame}
        hidden
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
      />
      {sandpackCode && bundle && SandpackView ? (
        <div className="section">
          <h2>Sandpack</h2>
          <p>
            Sandpack sends this copy to the CodeSandbox bundler. That is a separate site, not the
            isolated runner above. The import is pointed at the same Apixa bundle because{" "}
            <code>3.0.0-rc.1</code> is not an npm release the bundler can install.
          </p>
          <SandpackView
            template="vanilla-ts"
            theme={dark ? "dark" : "light"}
            files={{
              "/index.ts": sandpackCode,
              "/runtime.js": bundle,
            }}
            options={{ editorHeight: 360, showConsole: true, autorun: true }}
          />
        </div>
      ) : null}
    </div>
  );
}

function format(value: unknown) {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

async function copy(code: string) {
  await navigator.clipboard.writeText(code);
}
