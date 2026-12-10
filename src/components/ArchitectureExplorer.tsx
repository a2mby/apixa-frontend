import { useEffect, useRef, useState } from "react";
import gsap from "gsap";

const steps = [
  {
    title: "Effective config",
    text: "The call uses the operation's pre-resolved config. Precedence is root, then resource, then operation, then the request.",
  },
  {
    title: "Headers and request schemas",
    text: "Dynamic headers run once per logical call. schema.query runs synchronously and schema.body may be async, before pagination composition, middleware, file rules, and dispatch.",
  },
  {
    title: "Query transform",
    text: "The destination URL is built and transforms.request runs on request.query, including live pagination mapping.",
  },
  {
    title: "onRequest",
    text: "middleware.onRequest runs root, then resource, then operation. Afterwards the URL and query are synchronized, schema.query is checked again, and the query is serialized.",
  },
  {
    title: "Body",
    text: "transforms.request runs on the body. Opt-in file rules can throw ValidationError before dispatch. Then the body is serialized.",
  },
  {
    title: "Origin check",
    text: "For HTTP, a final URL on another origin throws SecurityError and nothing is sent.",
  },
  {
    title: "Execute",
    text: "HTTP goes through the transport with retry, onAttempt, and onAttemptResponse. A mock uses its store or mock handler and does not use the transport. getMany([]) returns before dispatch.",
  },
  {
    title: "Response processing",
    text: "Default order is unwrap, transform, parse, normalize, validate. settings.response.order may permute those five stages. The raw payload is kept as source. Mocks skip unwrap.",
  },
  {
    title: "onResponse",
    text: "middleware.onResponse sees the processed response, including source.",
  },
  {
    title: "Schema and invariants",
    text: "schema.response or the resource entity schema runs, then the built-in structural and pagination checks. schema.error can validate a failed JSON body and the call still fails.",
  },
  {
    title: "Return",
    text: "The call returns the data, or the ApiResponse envelope when full: true is set.",
  },
];

type Runtime = {
  defineApis: (...args: unknown[]) => { main: { users: object } };
  inspectSettings: (resource: object) => { request?: { timeout?: { total?: number } } };
  nextPageInput: (strategy: string, result: unknown, input: unknown) => unknown;
};

export default function ArchitectureExplorer() {
  const [active, setActive] = useState(0);
  const marker = useRef<HTMLSpanElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const [collection, setCollection] = useState("9000");
  const [apiTimeout, setApiTimeout] = useState("4000");
  const [resource, setResource] = useState("1500");
  const [resolved, setResolved] = useState("Not run yet");
  const [page, setPage] = useState(2);
  const [nextInput, setNextInput] = useState("Not run yet");

  function show(index: number) {
    setActive(index);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const item = list.current?.children[index] as HTMLElement | undefined;
    if (!marker.current || !item || reduce) {
      if (marker.current) gsap.set(marker.current, { y: item ? item.offsetTop + 14 : 0 });
      return;
    }
    gsap.to(marker.current, {
      y: item.offsetTop + 14,
      duration: 0.35,
      ease: "power2.out",
    });
  }

  async function resolveSettings() {
    const runtime = await loadRuntime();
    const layer = (value: string) =>
      value.trim() === "" ? undefined : { request: { timeout: Number(value) } };
    const collectionLayer = layer(collection);
    const apiLayer = layer(apiTimeout);
    const resourceLayer = layer(resource);
    const apis = runtime.defineApis(
      {
        main: {
          baseURL: "https://api.example.com",
          ...(apiLayer ? { settings: apiLayer } : {}),
          resources: {
            users: {
              path: "/users",
              ...(resourceLayer ? { settings: resourceLayer } : {}),
            },
          },
        },
      },
      collectionLayer ? { settings: collectionLayer } : undefined,
    );
    const inspection = runtime.inspectSettings(apis.main.users);
    setResolved(JSON.stringify(inspection.request ?? {}, null, 2));
  }

  async function resolvePage() {
    const runtime = await loadRuntime();
    const input = {
      query: { category: "books", page, sort: "name" },
      params: { org: "a" },
    };
    const result = runtime.nextPageInput(
      "page",
      { data: [{ id: "1" }, { id: "2" }], page, pageSize: 2, total: 7 },
      input,
    );
    setNextInput(JSON.stringify(result, null, 2));
  }

  useEffect(() => {
    void resolveSettings();
    void resolvePage();
    // The first resolution uses the initial field values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div>
      <section id="lifecycle" className="section">
        <h2>Request lifecycle</h2>
        <p>
          This is the order in <code>docs/architecture.md</code> for{" "}
          <code>request/pipeline.ts</code>. The marker moves when you choose a step. It is not a
          live trace of a call.
        </p>
        <div className="controls">
          <button className="button" type="button" onClick={() => show(Math.max(0, active - 1))}>
            Previous step
          </button>
          <button
            className="button"
            type="button"
            onClick={() => show(Math.min(steps.length - 1, active + 1))}
          >
            Next step
          </button>
        </div>
        <div className="steps-wrap">
          <span className="marker" ref={marker} aria-hidden="true" />
          <ol className="steps" ref={list}>
            {steps.map((step, index) => (
              <li key={step.title} data-active={index === active}>
                <button className="button-secondary" type="button" onClick={() => show(index)}>
                  {step.title}
                </button>
                <p>{step.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="settings" className="section">
        <h2>Settings layers</h2>
        <p>
          These three numbers are passed to <code>defineApis</code> and read back with{" "}
          <code>inspectSettings</code>. An empty field omits that layer. Operation{" "}
          <code>timeout</code> and per-call <code>timeout</code> are applied later and are not in
          this snapshot.
        </p>
        <div className="layers">
          <label>
            Collection timeout
            <input value={collection} onChange={(event) => setCollection(event.target.value)} />
          </label>
          <label>
            API timeout
            <input value={apiTimeout} onChange={(event) => setApiTimeout(event.target.value)} />
          </label>
          <label>
            Resource timeout
            <input value={resource} onChange={(event) => setResource(event.target.value)} />
          </label>
        </div>
        <button className="button" type="button" onClick={resolveSettings}>
          Resolve with inspectSettings
        </button>
        <pre id="settings-result">{resolved}</pre>
      </section>

      <section id="mocking" className="section">
        <h2>Mocking</h2>
        <svg viewBox="0 0 720 160" role="img" aria-labelledby="mock-title mock-desc">
          <title id="mock-title">Mock data stays inside the client</title>
          <desc id="mock-desc">
            A resource definition points at mock records, those records fill a store, and built-in
            operations read the store. There is no arrow to the network.
          </desc>
          <rect x="8" y="40" width="160" height="72" fill="var(--form)" stroke="var(--ink)" />
          <rect x="250" y="40" width="160" height="72" fill="var(--form)" stroke="var(--ink)" />
          <rect x="492" y="40" width="200" height="72" fill="var(--form)" stroke="var(--ink)" />
          <text x="20" y="80" fill="var(--ink)" fontSize="16">
            resource.mock
          </text>
          <text x="262" y="80" fill="var(--ink)" fontSize="16">
            Mock store
          </text>
          <text x="504" y="80" fill="var(--ink)" fontSize="16">
            Built-in operations
          </text>
          <path d="M168 76 H250" stroke="var(--ink)" />
          <path d="M410 76 H492" stroke="var(--ink)" />
        </svg>
        <p>
          Inline arrays are copied when the client is built. A function or a catalog id loads on
          first use. A custom operation that needs mock behavior sets its own <code>mock</code>{" "}
          handler. Mocking does not fall through to the network. <code>apixa/mocking/node</code>{" "}
          reads the filesystem and does not run in this page.
        </p>
      </section>

      <section id="operations" className="section">
        <h2>Built-in and custom operations</h2>
        <p>
          On Next, a resource path generates 13 built-ins. A custom declarative operation adds a
          method the backend actually has. Its <code>kind</code> comes from the HTTP method. Reads
          take options. Writes take a body unless <code>hasBody: false</code>. Stable 2.0.0 still
          generates 16 built-ins, including ones Next removed.
        </p>
      </section>

      <section id="response" className="section">
        <h2>Response stages</h2>
        <p>
          The default order is unwrap, transform, parse, normalize, validate.{" "}
          <code>settings.response.order</code> may list another permutation of those five names,
          each once. A paginated operation rejects a non-default order. Mocks skip unwrap in every
          order. <code>onResponse</code> and <code>schema.response</code> are not stages in that
          list.
        </p>
      </section>

      <section id="pagination" className="section">
        <h2>Pagination</h2>
        <p>
          <code>nextPageInput</code> builds the next call input from a page result. This control
          calls that function. It does not send a request. Strategies in this tree include page,
          cursor, and offset, plus documented presets. This control only demonstrates page.
        </p>
        <label>
          Current page
          <input
            type="number"
            min={1}
            value={page}
            onChange={(event) => setPage(Number(event.target.value))}
          />
        </label>
        <button className="button" type="button" onClick={resolvePage}>
          Build next input
        </button>
        <pre id="page-result">{nextInput}</pre>
      </section>
    </div>
  );
}

let runtimePromise: Promise<Runtime> | undefined;

function loadRuntime() {
  if (!runtimePromise) {
    const load = new Function("specifier", "return import(specifier)") as (
      specifier: string,
    ) => Promise<Runtime>;
    runtimePromise = load("/runtime/apixa-next.js");
  }
  return runtimePromise;
}
