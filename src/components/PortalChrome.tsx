import { Command } from "cmdk";
import { useEffect, useState } from "react";
import { Toaster, toast } from "sonner";
import { useDarkTheme } from "../playground/use-theme";
import { siteUrl } from "../site-url";

export interface CommandLink {
  label: string;
  href: string;
  hint?: string;
}

export interface CommandGroup {
  heading: string;
  items: CommandLink[];
}

interface Props {
  groups: CommandGroup[];
  install: string;
}

/**
 * The portal's ⌘K menu and the one Sonner toaster every island posts to.
 * Opens from the header button (`[data-open-command]`) or ⌘K / Ctrl+K.
 */
export default function PortalChrome({ groups, install }: Props) {
  const [open, setOpen] = useState(false);
  const dark = useDarkTheme();

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setOpen((value) => !value);
      }
    }
    function onClick(event: MouseEvent) {
      const target = event.target as Element | null;
      if (target?.closest("[data-open-command]")) setOpen(true);
    }
    window.addEventListener("keydown", onKey);
    document.addEventListener("click", onClick);
    document.documentElement.dataset.commandReady = "true";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onClick);
    };
  }, []);

  function go(href: string) {
    setOpen(false);
    if (/^https?:/.test(href)) window.open(href, "_blank", "noopener,noreferrer");
    else window.location.assign(siteUrl(href));
  }

  function toggleTheme() {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("starlight-theme", next);
      localStorage.setItem("apixa-theme", next);
    } catch {
      /* storage can be blocked; the theme still applies for this page */
    }
    setOpen(false);
  }

  async function copyInstall() {
    setOpen(false);
    try {
      await navigator.clipboard.writeText(install);
      toast.success("Install command copied", { description: install });
    } catch {
      toast.error("Could not reach the clipboard");
    }
  }

  return (
    <>
      <Command.Dialog
        open={open}
        onOpenChange={setOpen}
        label="Search"
        className="cmdk"
        overlayClassName="cmdk-overlay"
        contentClassName="cmdk-content"
        loop
      >
        <div className="cmdk-input-row">
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none">
            <circle cx="7" cy="7" r="4.75" stroke="currentColor" strokeWidth="1.5" />
            <path d="m10.5 10.5 3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          <Command.Input placeholder="Search docs, examples, pages…" />
          <kbd>esc</kbd>
        </div>
        <Command.List>
          <Command.Empty>Nothing matches that.</Command.Empty>
          <Command.Group heading="Actions">
            <Command.Item value="action copy install command" onSelect={() => void copyInstall()}>
              <span>Copy install command</span>
              <code className="cmdk-hint">{install}</code>
            </Command.Item>
            <Command.Item value="action switch theme dark light" onSelect={toggleTheme}>
              <span>Switch theme</span>
            </Command.Item>
          </Command.Group>
          {groups.map((group) => (
            <Command.Group key={group.heading} heading={group.heading}>
              {group.items.map((item) => (
                <Command.Item
                  key={`${group.heading}-${item.href}-${item.label}`}
                  value={`${group.heading} ${item.label} ${item.hint ?? ""} ${item.href}`}
                  onSelect={() => go(item.href)}
                >
                  <span>{item.label}</span>
                  {item.hint ? <span className="cmdk-hint">{item.hint}</span> : null}
                </Command.Item>
              ))}
            </Command.Group>
          ))}
        </Command.List>
      </Command.Dialog>
      <Toaster
        theme={dark ? "dark" : "light"}
        position="bottom-right"
        toastOptions={{ className: "portal-toast" }}
      />
    </>
  );
}
