import { Tabs } from "@base-ui/react/tabs";
import { useState } from "react";
import CopyCommand from "./CopyCommand";

/** The agents `a2mby/apixa-skills` documents and tests (docs/providers.md). */
const agents = [
  { value: "any", label: "Any agent", flag: "" },
  { value: "claude-code", label: "Claude Code", flag: " -a claude-code" },
  { value: "codex", label: "Codex", flag: " -a codex" },
  { value: "cursor", label: "Cursor", flag: " -a cursor" },
  { value: "gemini-cli", label: "Gemini CLI", flag: " -a gemini-cli" },
  { value: "opencode", label: "OpenCode", flag: " -a opencode" },
] as const;

interface Props {
  /** `npx skills add <repo> --skill … --skill …` without flags. */
  base: string;
}

/** The skills command for any agent or one agent. */
export default function SkillsGuide({ base }: Props) {
  const [agent, setAgent] = useState<string>("any");

  return (
    <Tabs.Root
      className="card card-hero skills-card"
      value={agent}
      onValueChange={(value) => {
        if (typeof value === "string") setAgent(value);
      }}
    >
      <header className="card-head">
        <h3>Install both skills</h3>
      </header>
      <Tabs.List className="pm-list agent-list" aria-label="Agent">
        {agents.map((item) => (
          <Tabs.Tab key={item.value} value={item.value} className="pm-tab">
            {item.label}
          </Tabs.Tab>
        ))}
        <Tabs.Indicator className="pm-indicator" renderBeforeHydration />
      </Tabs.List>
      {agents.map((item) => (
        <Tabs.Panel key={item.value} value={item.value} className="pm-panel">
          <CopyCommand command={`${base}${item.flag} -y`} />
        </Tabs.Panel>
      ))}
    </Tabs.Root>
  );
}
