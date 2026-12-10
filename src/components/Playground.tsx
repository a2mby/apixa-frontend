import { Select } from "@base-ui/react/select";
import { Tabs } from "@base-ui/react/tabs";
import { motion, useReducedMotion } from "motion/react";
import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import type { ExampleMeta } from "../../examples/catalog";
import {
  frameDocument,
  isClipped,
  parsePlaygroundMessage,
  rewriteApixaImports,
  type PlaygroundMessage,
} from "../playground/messages";
import { useDarkTheme } from "../playground/use-theme";
import { release } from "../release";
import { siteUrl } from "../site-url";
import { exampleProject } from "../playground/project";
import { decodeCode, projectZip, SHARE_PARAM, shareUrl } from "../playground/share";

const RUNTIME = "/runtime/apixa.js";
const VALIDATION_RUNTIME = "/runtime/apixa-validation.js";

interface Props {
  examples: ExampleMeta[];
  sources: Record<string, string>;
  initialId?: string;
}

type EditorModule = {
  View: typeof import("@uiw/react-codemirror").default;
  javascript: typeof import("@codemirror/lang-javascript").javascript;
  label: import("@uiw/react-codemirror").Extension;
};

export default function Playground({ examples, sources, initialId }: Props) {
  const runnable = examples.filter((example) => example.browser);
  const starting = runnable.find((example) => example.id === initialId) ?? runnable[0];
  const [exampleId, setExampleId] = useState(starting?.id ?? "");
  const selected = runnable.find((example) => example.id === exampleId) ?? runnable[0];
  const original = selected ? (sources[selected.file] ?? "") : "";
  const [code, setCode] = useState(original);
  const [expanded, setExpanded] = useState(false);
  const [output, setOutput] = useState<PlaygroundMessage | null>(null);
  const [running, setRunning] = useState(false);
  const [editor, setEditor] = useState<EditorModule | null>(null);
  const [narrow, setNarrow] = useState(false);
  const [tab, setTab] = useState("result");
  const [mod, setMod] = useState("⌘");
  const [duration, setDuration] = useState<number | null>(null);
  const started = useRef(0);
  const frame = useRef<HTMLIFrameElement>(null);
  const runId = useRef(0);
  const timeout = useRef<number | null>(null);
  const activeRun = useRef<number | null>(null);

  function cancelRun() {
    activeRun.current = null;
    if (timeout.current !== null) window.clearTimeout(timeout.current);
    timeout.current = null;
  }
  const reduce = useReducedMotion();
  const dark = useDarkTheme();
  const items = runnable.map((example) => ({ value: example.id, label: example.title }));
  const runLatest = useRef<() => void>(() => {});

  // A shared link carries edited code for one example. It runs only when the visitor presses Run.
  const pendingShare = useRef<{ id: string; code: string } | null>(null);
  // True while the editor holds code from someone else's link.
  const [fromShare, setFromShare] = useState(false);
  useEffect(() => {
    const shared = new URLSearchParams(window.location.search).get(SHARE_PARAM);
    if (!shared) return;
    const decoded = decodeCode(shared);
    if (decoded === null) {
      toast.error("This share link is damaged", { description: "Showing the original example instead." });
      return;
    }
    const id = window.location.hash.slice(1) || (runnable[0]?.id ?? "");
    pendingShare.current = { id, code: decoded };
    toast("Opened a shared version", { description: "Reset restores the original example." });
    // Only the first load reads the link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    cancelRun();
    setRunning(false);
    const share = pendingShare.current;
    if (share && share.id === selected?.id) {
      pendingShare.current = null;
      setCode(share.code);
      setFromShare(share.code !== original);
    } else {
      setCode(original);
      setFromShare(false);
    }
    setOutput(null);
    // `selected` changes together with `original`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [original]);

  useEffect(() => {
    function selectHash() {
      const id = window.location.hash.slice(1);
      const match = examples.find((example) => example.browser && example.id === id);
      if (!match) return;
      cancelRun();
      setRunning(false);
      setExampleId(match.id);
    }
    selectHash();
    window.addEventListener("hashchange", selectHash);
    return () => window.removeEventListener("hashchange", selectHash);
  }, [examples]);

  useEffect(() => () => cancelRun(), []);

  useEffect(() => {
    if (!/Mac|iPhone|iPad/.test(navigator.platform)) setMod("Ctrl");
  }, []);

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
        if (!cancel)
          setEditor({
            View: view.default,
            javascript: lang.javascript,
            // The textbox CodeMirror renders is the element screen readers land on.
            label: view.EditorView.contentAttributes.of({ "aria-label": "Example editor" }),
          });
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
      const id = activeRun.current;
      if (id === null) return;
      const message = parsePlaygroundMessage(event.data, id);
      if (!message) return;
      cancelRun();
      setDuration(Math.round(performance.now() - started.current));
      setOutput(message);
      setRunning(false);
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        runLatest.current();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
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
    cancelRun();
    const id = ++runId.current;
    activeRun.current = id;
    started.current = performance.now();
    setRunning(true);
    setDuration(null);
    setOutput(null);
    try {
      const response = await fetch(siteUrl(RUNTIME));
      if (!response.ok) throw new Error(`The apixa ${release.version} bundle did not load.`);
      const { transform } = await import("sucrase");
      const js = transform(rewriteApixaImports(code), {
        transforms: ["typescript"],
        disableESTransforms: true,
      }).code;
      const source = await response.text();
      if (activeRun.current !== id || !frame.current) return;
      frame.current.srcdoc = frameDocument(source, js, id);
      timeout.current = window.setTimeout(() => {
        if (activeRun.current !== id) return;
        cancelRun();
        setRunning(false);
        setOutput({
          source: "apixa-playground",
          id,
          ok: false,
          error: "The example did not finish within 15 seconds.",
        });
      }, 15_000);
    } catch (error) {
      if (activeRun.current !== id) return;
      cancelRun();
      setRunning(false);
      setOutput({
        source: "apixa-playground",
        id,
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  async function share() {
    if (!selected) return;
    const link = shareUrl(window.location, selected.id, code);
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Link copied", {
        description: edited ? "It opens this example with your edits." : "It opens this example.",
      });
    } catch {
      window.prompt("Copy this link", link);
    }
  }

  function download() {
    if (!selected) return;
    // Running a download executes on the visitor's machine, outside the browser sandbox.
    if (
      fromShare &&
      !window.confirm(
        "This code came from a shared link, not from Apixa. The project runs on your computer with npm start. Download it only if you have read the code and trust it.",
      )
    ) {
      return;
    }
    const project = exampleProject(code, selected.id);
    const zip = projectZip(project);
    const url = URL.createObjectURL(new Blob([zip as BlobPart], { type: "application/zip" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${project.name}.zip`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
    toast.success(`${project.name}.zip downloaded`, { description: "Run npm install, then npm start." });
  }

  runLatest.current = () => {
    if (selected && !running) void run();
  };

  const edited = code !== original;
  const operationCount = output?.ok && Array.isArray(output.operations) ? output.operations.length : null;
  const logCount = output?.logs?.length ?? 0;

  const statusState = running ? "running" : !output ? "idle" : output.ok ? "ok" : "fail";

  return (
    <div>
      <div className="toolbar">
        <div className="select-field">
          <Select.Root
            items={items}
            value={selected?.id ?? null}
            onValueChange={(value) => {
              if (typeof value !== "string") return;
              cancelRun();
              setRunning(false);
              setExampleId(value);
              history.replaceState(null, "", `${window.location.pathname}#${value}`);
            }}
          >
            <Select.Label className="select-label">Example</Select.Label>
            <Select.Trigger className="select-trigger" aria-label="Example">
              <Select.Value />
              <Select.Icon>
                <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
                  <path d="M11 10H5l3 3.5zm0-4H5l3-3.5z" />
                </svg>
              </Select.Icon>
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner className="select-positioner" sideOffset={6}>
                <Select.Popup className="select-popup">
                  <Select.List>
                    {runnable.map((example) => (
                      <Select.Item key={example.id} value={example.id} className="select-item">
                        <Select.ItemIndicator className="select-item-indicator">
                          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none">
                            <path d="m3 8.5 3.5 3.5L13 4.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        </Select.ItemIndicator>
                        <Select.ItemText className="select-item-text">{example.title}</Select.ItemText>
                      </Select.Item>
                    ))}
                  </Select.List>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        </div>
        <div className="toolbar-group">
          <button
            className="button"
            type="button"
            onClick={() => void run()}
            disabled={!selected || running}
            title={`Run (${mod}↵)`}
          >
            <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="currentColor">
              <path d="M3 1.8v8.4a.6.6 0 0 0 .9.5l6.9-4.2a.6.6 0 0 0 0-1L3.9 1.3a.6.6 0 0 0-.9.5Z" />
            </svg>
            Run
          </button>
        </div>
        <div className="toolbar-group">
          <button
            className="button-ghost"
            type="button"
            disabled={!edited && !output}
            onClick={() => {
              cancelRun();
              setRunning(false);
              setOutput(null);
              setCode(original);
              setFromShare(false);
              toast("Example reset", { description: selected?.title });
            }}
          >
            Reset
          </button>
          <button
            className="button-ghost"
            type="button"
            onClick={() => {
              void copy(code).then(
                () => toast.success("Code copied to clipboard"),
                () => toast.error("Could not reach the clipboard"),
              );
            }}
          >
            Copy
          </button>
          <button
            className="button-ghost expand-toggle"
            type="button"
            onClick={() => setExpanded((value) => !value)}
          >
            {expanded ? "Shrink editor" : "Expand editor"}
          </button>
        </div>
        <span className="spacer" />
        <div className="toolbar-group">
          <button className="button-ghost" type="button" onClick={() => void share()} disabled={!selected}>
            <svg aria-hidden="true" width="13" height="13" viewBox="0 0 16 16" fill="none">
              <path d="M6.5 9.5a3 3 0 0 0 4.2 0l2.3-2.3a3 3 0 0 0-4.2-4.2l-.9.9M9.5 6.5a3 3 0 0 0-4.2 0L3 8.8A3 3 0 0 0 7.2 13l.9-.9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            Share link
          </button>
          <button
            className="button-ghost"
            type="button"
            onClick={download}
            disabled={!selected}
            aria-label={`Download this example as a project for ${release.spec}`}
          >
            <svg aria-hidden="true" width="13" height="13" viewBox="0 0 16 16" fill="none">
              <path d="M8 2.5v8m0 0-3-3m3 3 3-3M3 13.5h10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Download
          </button>
        </div>
      </div>
      {fromShare ? (
        <p className="share-notice" role="note">
          <strong>Shared code.</strong> This came from a link, not from Apixa. It runs here only in the
          sandbox when you press Run. Read it before downloading. Reset restores the original example.
        </p>
      ) : null}
      <div className="example-meta-row">
        {selected?.category ? <span className="example-category">{selected.category}</span> : null}
        <p className="example-description">{selected?.description}</p>
      </div>
      <div className="playground" style={{ "--editor-h": height } as CSSProperties}>
        <div className="panel">
          <div className="panel-head">
            <span className="file">{selected?.file ?? "example.ts"}</span>
            {edited ? (
              <span className="edited" title="Changed from the original example">
                Edited
              </span>
            ) : null}
            <span className="runtime-version">
              Runs <code>{release.spec}</code>
            </span>
          </div>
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
              extensions={[editor.javascript({ typescript: true }), editor.label]}
              onChange={setCode}
            />
          )}
        </div>
        <motion.div
          className="panel output"
          key={output ? `run-${output.id}` : "idle"}
          initial={reduce || !output ? false : { opacity: 0.6, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
        >
          <div className="panel-head">
            <h2>Output</h2>
            <span className="status" data-state={statusState}>
              <span className="visually-hidden">Status: </span>
              <span id="run-status">{status}</span>
              {duration !== null && output ? <span className="duration">{duration} ms</span> : null}
            </span>
          </div>
          <Tabs.Root className="output-tabs" value={tab} onValueChange={(value) => setTab(String(value))}>
            <Tabs.List className="output-tab-list" aria-label="Output">
              <Tabs.Tab value="result" className="output-tab">
                Result
              </Tabs.Tab>
              <Tabs.Tab value="operations" className="output-tab">
                <span className="tab-long">Operations</span>
                <span className="tab-short">Ops</span>
                {operationCount !== null ? <span className="tab-count">{operationCount}</span> : null}
              </Tabs.Tab>
              <Tabs.Tab value="trace" className="output-tab">
                Trace
              </Tabs.Tab>
              <Tabs.Tab value="console" className="output-tab">
                Console
                {logCount > 0 ? <span className="tab-count">{output?.logTotal ?? logCount}</span> : null}
              </Tabs.Tab>
              <Tabs.Indicator className="output-tab-indicator" renderBeforeHydration />
            </Tabs.List>
            <div className="output-body">
              <Tabs.Panel value="result" keepMounted className="output-panel">
                {output?.ok ? (
                  <pre id="run-result">{format(output.result)}</pre>
                ) : output?.error ? (
                  <>
                    <pre id="run-result" hidden>
                      —
                    </pre>
                    <pre className="error" role="alert">
                      {output.error}
                    </pre>
                  </>
                ) : (
                  <div className="output-empty">
                    <pre id="run-result" hidden>
                      —
                    </pre>
                    {running ? (
                      <p>Running {selected?.file}…</p>
                    ) : (
                      <p>
                        Press <strong>Run</strong>
                        <span className="kbd-hint">
                          {" "}
                          or <kbd>{mod}</kbd>
                          <kbd>↵</kbd>
                        </span>{" "}
                        to execute this example.
                      </p>
                    )}
                  </div>
                )}
              </Tabs.Panel>
              <Tabs.Panel value="operations" keepMounted className="output-panel">
                <pre id="run-operations">
                  {output?.ok && output.operations ? format(output.operations) : "—"}
                </pre>
              </Tabs.Panel>
              <Tabs.Panel value="trace" keepMounted className="output-panel">
                <pre id="run-trace">
                  {output?.ok
                    ? output.trace
                      ? format(output.trace)
                      : "This example did not record a transport. Inline mocks do not send HTTP."
                    : "—"}
                </pre>
              </Tabs.Panel>
              <Tabs.Panel value="console" keepMounted className="output-panel">
                <pre>{output?.logs?.join("\n") || (output ? "Nothing was logged." : "—")}</pre>
                {output?.logs && output.logTotal && output.logTotal > output.logs.length ? (
                  <p className="output-note">
                    Showing the first {output.logs.length} of {new Intl.NumberFormat().format(output.logTotal)} lines.
                  </p>
                ) : null}
              </Tabs.Panel>
            </div>
          </Tabs.Root>
        </motion.div>
      </div>
      <iframe
        title="Example runner"
        ref={frame}
        hidden
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
      />
    </div>
  );
}

function format(value: unknown) {
  if (value === undefined) return "undefined";
  if (isClipped(value)) {
    const number = new Intl.NumberFormat();
    return `${value.text}\n…\n\nClipped: showing ${number.format(value.text.length)} of ${number.format(value.length)} characters.`;
  }
  try {
    return JSON.stringify(value, (_key, item: unknown) => (typeof item === "bigint" ? `${item}n` : item), 2);
  } catch {
    return String(value);
  }
}

async function copy(code: string) {
  await navigator.clipboard.writeText(code);
}
