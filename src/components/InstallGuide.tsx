import { Tabs } from "@base-ui/react/tabs";
import { type CSSProperties, useEffect, useState } from "react";
import CopyCommand from "./CopyCommand";

const managers = {
  npm: "npm install",
  pnpm: "pnpm add",
  yarn: "yarn add",
  bun: "bun add",
} as const;

type Manager = keyof typeof managers;
const STORAGE_KEY = "apixa-package-manager";

interface Props {
  /** `apixa@<pinned version>`, from `src/release.ts`. */
  spec: string;
  /** The command that adds both Apixa skills. */
  skills: string;
}

interface Option {
  title: string;
  tags: string[];
  extra: string;
}

const options: Option[] = [
  { title: "Core", tags: ["apixa", "apixa/core", "apixa/mocking"], extra: "" },
  {
    title: "Full",
    tags: ["+ React", "+ TanStack Query", "+ Zod"],
    extra: " react @tanstack/react-query zod",
  },
  { title: "React only", tags: ["apixa/react", "apixa/react/advanced"], extra: " @tanstack/react-query" },
  { title: "Zod only", tags: ["apixa/validation"], extra: " zod" },
];

/** Every install command, switched by package manager. The choice is remembered per browser. */
export default function InstallGuide({ spec, skills }: Props) {
  const [manager, setManager] = useState<Manager>("npm");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved && saved in managers) setManager(saved as Manager);
    } catch {
      /* storage blocked: npm stays selected */
    }
  }, []);

  function choose(value: unknown) {
    if (typeof value !== "string" || !(value in managers)) return;
    setManager(value as Manager);
    try {
      localStorage.setItem(STORAGE_KEY, value);
    } catch {
      /* the choice still applies to this page */
    }
  }

  return (
    <Tabs.Root className="pm" value={manager} onValueChange={choose}>
      <div className="pm-bar">
        <Tabs.List className="pm-list" aria-label="Package manager">
          {(Object.keys(managers) as Manager[]).map((name) => (
            <Tabs.Tab key={name} value={name} className="pm-tab">
              {name}
            </Tabs.Tab>
          ))}
          <Tabs.Indicator className="pm-indicator" renderBeforeHydration />
        </Tabs.List>
      </div>
      {(Object.keys(managers) as Manager[]).map((name) => {
        const add = `${managers[name]} ${spec}`;
        return (
          <Tabs.Panel key={name} value={name} className="pm-panel">
            <article className="card card-hero">
              <header className="card-head">
                <h2>One-command setup</h2>
                <span className="badge">Recommended</span>
              </header>
              <ul className="tags" aria-label="Includes">
                <li>Core</li>
                <li>React</li>
                <li>TanStack Query</li>
                <li>Zod</li>
                <li>2 agent skills</li>
              </ul>
              <CopyCommand command={`${add} react @tanstack/react-query zod && ${skills}`} />
            </article>
            <div className="card-grid">
              {options.map((option, index) => (
                <article
                  key={option.title}
                  className="card"
                  style={{ "--d": `${80 + index * 60}ms` } as CSSProperties}
                >
                  <header className="card-head">
                    <h3>{option.title}</h3>
                  </header>
                  <ul className="tags tags-mono" aria-label="Enables">
                    {option.tags.map((tag) => (
                      <li key={tag}>{tag}</li>
                    ))}
                  </ul>
                  <CopyCommand command={`${add}${option.extra}`} />
                </article>
              ))}
            </div>
          </Tabs.Panel>
        );
      })}
    </Tabs.Root>
  );
}
