/** WAI-ARIA tabs for the hero code window: click, arrow keys, Home and End. */
export function mountTabs(): void {
  document.querySelectorAll<HTMLElement>("[data-tabs]").forEach((root) => {
    const tabs = [...root.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    const select = (next: HTMLButtonElement, focus: boolean) => {
      for (const tab of tabs) {
        const on = tab === next;
        tab.setAttribute("aria-selected", String(on));
        tab.tabIndex = on ? 0 : -1;
        const panel = document.getElementById(tab.getAttribute("aria-controls") ?? "");
        if (panel) panel.hidden = !on;
      }
      if (focus) next.focus();
    };
    tabs.forEach((tab, index) => {
      tab.addEventListener("click", () => select(tab, false));
      tab.addEventListener("keydown", (event) => {
        const last = tabs.length - 1;
        const target =
          event.key === "ArrowRight"
            ? tabs[index === last ? 0 : index + 1]
            : event.key === "ArrowLeft"
              ? tabs[index === 0 ? last : index - 1]
              : event.key === "Home"
                ? tabs[0]
                : event.key === "End"
                  ? tabs[last]
                  : null;
        if (!target) return;
        event.preventDefault();
        select(target, true);
      });
    });
  });
}
