import { useState } from "react";
import { toast } from "sonner";

interface Props {
  command: string;
}

/** A shell command with a copy button. Feedback goes to the portal's Sonner toaster. */
export default function CopyCommand({ command }: Props) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      toast.success("Copied to clipboard", { description: command });
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error("Could not reach the clipboard");
    }
  }

  return (
    <div className="command">
      <span className="command-prompt" aria-hidden="true">
        $
      </span>
      <code>{command}</code>
      <button
        type="button"
        className="icon-button"
        onClick={() => void copy()}
        aria-label={copied ? "Copied" : `Copy: ${command}`}
        data-copied={copied || undefined}
      >
        {copied ? (
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none">
            <path d="m3.5 8.5 3 3 6-7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ) : (
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none">
            <rect x="5.25" y="5.25" width="8" height="8" rx="1.75" stroke="currentColor" strokeWidth="1.4" />
            <path d="M10.5 3.25V3A1.75 1.75 0 0 0 8.75 1.25H4A1.75 1.75 0 0 0 2.25 3v4.75A1.75 1.75 0 0 0 4 9.5h.25" stroke="currentColor" strokeWidth="1.4" />
          </svg>
        )}
      </button>
    </div>
  );
}
