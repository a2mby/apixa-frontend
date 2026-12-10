import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { siteUrl } from "../site-url";

/** The order in docs/architecture.md for request/pipeline.ts. */
const steps = [
  {
    phase: "Prepare",
    title: "Effective config",
    text: "The call uses the operation's pre-resolved config. Precedence is root, then resource, then operation, then the request.",
  },
  {
    phase: "Prepare",
    title: "Headers and request schemas",
    text: "Dynamic headers run once per logical call. schema.query runs synchronously and schema.body may be async, before pagination composition, middleware, file rules, and dispatch.",
  },
  {
    phase: "Prepare",
    title: "Query transform",
    text: "The destination URL is built and transforms.request runs on request.query, including live pagination mapping.",
  },
  {
    phase: "Prepare",
    title: "onRequest",
    text: "middleware.onRequest runs root, then resource, then operation. Afterwards the URL and query are synchronized, schema.query is checked again, and the query is serialized.",
  },
  {
    phase: "Prepare",
    title: "Body",
    text: "transforms.request runs on the body. Opt-in file rules can throw ValidationError before dispatch. Then the body is serialized.",
  },
  {
    phase: "Send",
    title: "Origin check",
    text: "For HTTP, a final URL on another origin throws SecurityError and nothing is sent.",
  },
  {
    phase: "Send",
    title: "Execute",
    text: "HTTP goes through the transport with retry, onAttempt, and onAttemptResponse. A mock uses its store or mock handler and does not use the transport. getMany([]) returns before dispatch.",
  },
  {
    phase: "Receive",
    title: "Response processing",
    text: "Default order is unwrap, transform, parse, normalize, validate. settings.response.order may permute those five stages. The raw payload is kept as source. Mocks skip unwrap.",
  },
  {
    phase: "Receive",
    title: "onResponse",
    text: "middleware.onResponse sees the processed response, including source.",
  },
  {
    phase: "Receive",
    title: "Schema and invariants",
    text: "schema.response or the resource entity schema runs, then the built-in structural and pagination checks. schema.error can validate a failed JSON body and the call still fails.",
  },
  {
    phase: "Receive",
    title: "Return",
    text: "The call returns the data, or the ApiResponse envelope when full: true is set.",
  },
];

type Runtime = {
  defineApis: (...args: unknown[]) => { main: { users: object } };
  inspectSettings: (resource: object) => { request?: { timeout?: { total?: number } } };
  nextPageInput: (strategy: string, result: unknown, input: unknown) => unknown;
};

/** Step-by-step view of the request pipeline. ←/→ move between steps. */
export function Lifecycle() {
  const [active, setActive] = useState(0);
  const rail = useRef<HTMLOListElement>(null);
  const step = steps[active]!;

  function go(index: number, focus = false) {
    const next = Math.min(steps.length - 1, Math.max(0, index));
    setActive(next);
    if (focus) rail.current?.querySelectorAll("button")[next]?.focus();
  }

  function onKey(event: KeyboardEvent) {
    const keys: Record<string, number> = {
      ArrowDown: active + 1,
      ArrowRight: active + 1,
      ArrowUp: active - 1,
      ArrowLeft: active - 1,
      Home: 0,
      End: steps.length - 1,
    };
    const target = keys[event.key];
    if (target === undefined) return;
    event.preventDefault();
    go(target, true);
  }

  return (
    <div className="lifecycle" style={{ "--progress": (active + 1) / steps.length } as CSSProperties}>
      <ol className="rail" ref={rail} aria-label="Pipeline steps" onKeyDown={onKey}>
        {steps.map((item, index) => (
          <li key={item.title} data-state={index === active ? "active" : index < active ? "done" : "todo"}>
            {index === 0 || steps[index - 1]!.phase !== item.phase ? (
              <span className="rail-phase" aria-hidden="true">
                {item.phase}
              </span>
            ) : null}
            <button
              type="button"
              aria-current={index === active ? "step" : undefined}
              tabIndex={index === active ? 0 : -1}
              onClick={() => go(index)}
            >
              <span className="rail-index">{index + 1}</span>
              <span className="rail-title">{item.title}</span>
            </button>
          </li>
        ))}
      </ol>
      <article className="step-card" aria-live="polite">
        <div className="step-meta">
          <span className="step-phase">{step.phase}</span>
          <span className="step-count">
            Step {active + 1} of {steps.length}
          </span>
        </div>
        <div className="step-bar" aria-hidden="true">
          <span />
        </div>
        <h3 key={step.title} className="step-title">
          {step.title}
        </h3>
        <p key={`${step.title}-text`} className="step-text">
          {step.text}
        </p>
        <div className="step-nav">
          <button className="button-secondary" type="button" onClick={() => go(active - 1)} disabled={active === 0}>
            Previous step
          </button>
          <button
            className="button"
            type="button"
            onClick={() => go(active + 1)}
            disabled={active === steps.length - 1}
          >
            Next step
          </button>
        </div>
      </article>
    </div>
  );
}

const layers = [
  { id: "collection", label: "Collection", initial: "9000" },
  { id: "api", label: "API", initial: "4000" },
  { id: "resource", label: "Resource", initial: "1500" },
] as const;

/** Three timeout layers passed to defineApis and read back with inspectSettings. */
export function SettingsLayers() {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(layers.map((layer) => [layer.id, layer.initial])),
  );
  const [resolved, setResolved] = useState("Loading the runtime…");
  const [total, setTotal] = useState<number | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    const layer = (value: string | undefined) =>
      !value || value.trim() === "" ? undefined : { request: { timeout: Number(value) } };
    void loadRuntime()
      .then((runtime) => {
        const collection = layer(values.collection);
        const api = layer(values.api);
        const resource = layer(values.resource);
        const apis = runtime.defineApis(
          {
            main: {
              baseURL: "https://api.example.com",
              ...(api ? { settings: api } : {}),
              resources: { users: { path: "/users", ...(resource ? { settings: resource } : {}) } },
            },
          },
          collection ? { settings: collection } : undefined,
        );
        const request = runtime.inspectSettings(apis.main.users).request ?? {};
        if (!current) return;
        setError(null);
        setTotal(request.timeout?.total ?? null);
        setResolved(JSON.stringify(request, null, 2));
      })
      .catch((reason: unknown) => {
        if (!current) return;
        setError(reason instanceof Error ? reason.message : String(reason));
        setTotal(null);
      });
    return () => {
      current = false;
    };
  }, [values]);

  // The innermost filled layer is the one inspectSettings reports.
  const winner = [...layers].reverse().find((layer) => (values[layer.id] ?? "").trim() !== "")?.id;

  return (
    <div className="settings-demo">
      <div className="layer-stack">
        {layers.map((layer, index) => {
          const value = values[layer.id] ?? "";
          const empty = value.trim() === "";
          return (
            <label
              key={layer.id}
              className="layer"
              data-state={empty ? "empty" : layer.id === winner ? "wins" : "shadowed"}
              style={{ "--i": index } as CSSProperties}
            >
              <span className="layer-name">
                {layer.label}
                <span className="layer-tag">{empty ? "omitted" : layer.id === winner ? "wins" : "overridden"}</span>
              </span>
              <span className="layer-input">
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={100}
                  value={value}
                  aria-label={`${layer.label} timeout in milliseconds`}
                  aria-invalid={error && !empty ? true : undefined}
                  onChange={(event) => setValues((all) => ({ ...all, [layer.id]: event.target.value }))}
                />
                <span aria-hidden="true">ms</span>
              </span>
            </label>
          );
        })}
      </div>
      <div className="result-card" data-state={error ? "error" : "ok"}>
        <div className="result-head">
          <span>Effective timeout</span>
          <strong className="result-value">
            {error ? "—" : total === undefined ? "…" : total === null ? "default" : `${new Intl.NumberFormat().format(total)} ms`}
          </strong>
        </div>
        {error ? (
          <p className="result-error" role="alert">
            {error}
          </p>
        ) : null}
        <pre id="settings-result" aria-label="inspectSettings(users).request">
          {resolved}
        </pre>
      </div>
    </div>
  );
}

const PAGE_SIZE = 2;
const TOTAL = 7;
const LAST_PAGE = Math.ceil(TOTAL / PAGE_SIZE);

/** Calls nextPageInput for a page result. No request is sent. */
export function PaginationDemo() {
  const [page, setPage] = useState(2);
  const [nextInput, setNextInput] = useState<string | null>("");

  useEffect(() => {
    let current = true;
    void loadRuntime().then((runtime) => {
      const input = { query: { category: "books", page, sort: "name" }, params: { org: "a" } };
      const result = runtime.nextPageInput(
        "page",
        { data: [{ id: "1" }, { id: "2" }], page, pageSize: PAGE_SIZE, total: TOTAL },
        input,
      );
      if (current) setNextInput(result === null ? null : JSON.stringify(result, null, 2));
    });
    return () => {
      current = false;
    };
  }, [page]);

  const set = (value: number) => setPage(Math.min(LAST_PAGE, Math.max(1, value)));

  return (
    <div className="page-demo">
      <div className="pager" role="group" aria-label="Current page">
        {Array.from({ length: LAST_PAGE }, (_, index) => index + 1).map((value) => (
          <button
            key={value}
            type="button"
            className="pager-page"
            aria-pressed={value === page}
            aria-label={`Page ${value}`}
            onClick={() => set(value)}
          >
            {value}
          </button>
        ))}
        <span className="pager-meta">
          {TOTAL} items · {PAGE_SIZE} per page
        </span>
      </div>
      <div className="result-card" data-state={nextInput === null ? "end" : "ok"}>
        <div className="result-head">
          <span>nextPageInput("page", …)</span>
          <strong className="result-value">{nextInput === null ? "Last page" : `Page ${page + 1}`}</strong>
        </div>
        <pre id="page-result">
          {nextInput === null ? "null: there is no next page, so there is no next input." : nextInput || "Loading…"}
        </pre>
      </div>
    </div>
  );
}

let runtimePromise: Promise<Runtime> | undefined;

function loadRuntime() {
  if (!runtimePromise) {
    const load = new Function("specifier", "return import(specifier)") as (
      specifier: string,
    ) => Promise<Runtime>;
    runtimePromise = load(siteUrl("/runtime/apixa.js"));
  }
  return runtimePromise;
}
