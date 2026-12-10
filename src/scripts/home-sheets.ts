import gsap from "gsap";

/** Fans the copies to their own height so the control stays on the first screen. */
export function mountSheets(): void {
  const button = document.querySelector<HTMLButtonElement>("#fan-sheets");
  const calls = document.querySelector<HTMLElement>("#sheet-calls");
  const resource = document.querySelector<HTMLElement>("#sheet-resource");
  const definition = document.querySelector<HTMLElement>("#sheet-definition");
  const stack = document.querySelector<HTMLElement>("#api-sheets");
  if (!button || !calls || !resource || !definition || !stack) return;

  const narrow = window.matchMedia("(max-width: 960px)");
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const sheets = [definition, resource, calls];
  const closed = sheets.map(readOffset);
  let open = false;
  let generation = 0;

  const label = (next: boolean) => (next ? "Stack the copies" : "Show the copies");
  const motion = () => (reduce.matches ? 0 : 0.5);

  const release = () => {
    stack.classList.remove("is-open");
    gsap.set(sheets, { clearProps: "transform" });
    gsap.set(stack, { clearProps: "height" });
  };

  const fan = (animate: boolean) => {
    stack.classList.add("is-open");
    const from = sheets.map(readOffset);
    const heights = sheets.map((sheet) => sheet.offsetHeight);
    const placed = placeSheets(heights, roomForSheets());
    const tween = {
      duration: animate ? motion() : 0,
      ease: "power2.out",
      overwrite: "auto" as const,
    };
    gsap.to(stack, { height: placed.height, ...tween });
    gsap.fromTo(definition, from[0], { x: 0, y: placed.y[0], rotation: -0.4, ...tween });
    gsap.fromTo(resource, from[1], {
      x: 16,
      y: placed.y[1],
      rotation: 0.6,
      ...tween,
      delay: animate && !reduce.matches ? 0.06 : 0,
    });
    gsap.fromTo(calls, from[2], {
      x: 32,
      y: placed.y[2],
      rotation: 1,
      ...tween,
      delay: animate && !reduce.matches ? 0.12 : 0,
    });
  };

  const roomForSheets = () => {
    const top = stack.getBoundingClientRect().top + window.scrollY;
    const buttonBlock = button.offsetHeight + parseFloat(getComputedStyle(button).marginTop);
    return Math.max(window.innerHeight - top - buttonBlock - 10, 240);
  };

  const stackCopies = (animate: boolean) => {
    const generationId = generation;
    const tween = {
      duration: animate ? motion() : 0,
      ease: "power2.out",
      overwrite: "auto" as const,
    };
    const timeline = gsap.timeline({
      onComplete: () => {
        if (generationId === generation && !open) release();
      },
    });
    timeline.to(stack, { height: "24rem", ...tween }, 0);
    sheets.forEach((sheet, index) => {
      timeline.to(
        sheet,
        { x: closed[index].x, y: closed[index].y, rotation: 0, ...tween },
        0,
      );
    });
  };

  const apply = (next: boolean, animate: boolean) => {
    generation += 1;
    open = next;
    button.setAttribute("aria-expanded", String(open));
    button.textContent = label(open);
    if (narrow.matches) {
      release();
      return;
    }
    if (open) fan(animate);
    else stackCopies(animate);
  };

  button.addEventListener("click", () => apply(!open, true));
  narrow.addEventListener("change", () => {
    if (narrow.matches) release();
    else apply(open, false);
  });
  window.addEventListener("resize", () => {
    if (open && !narrow.matches) fan(false);
  });
}

function readOffset(sheet: HTMLElement): { x: number; y: number } {
  const raw = getComputedStyle(sheet).transform;
  if (!raw || raw === "none") return { x: 0, y: 0 };
  const matrix = new DOMMatrix(raw);
  return { x: matrix.m41, y: matrix.m42 };
}

/** Keeps each sheet readable and leaves the control on the first screen. */
function placeSheets(heights: number[], room: number): { y: number[]; height: number } {
  const minGap = 10;
  const gap = Math.min(14, Math.max(minGap, (room - heights.reduce((sum, height) => sum + height, 0) - 8) / 2));
  let y1 = heights[0] + gap;
  let y2 = y1 + heights[1] + gap;
  if (y2 + heights[2] + 8 > room) {
    const overflow = y2 + heights[2] + 8 - room;
    const spare = Math.max(0, gap - minGap) * 2;
    const cut = Math.min(overflow, spare);
    y1 -= cut / 2;
    y2 -= cut;
  }
  const minStep = 64;
  if (y2 + heights[2] + 8 > room) {
    const overflow = y2 + heights[2] + 8 - room;
    const slack1 = Math.max(y1 - minStep, 0);
    const slack2 = Math.max(y2 - y1 - minStep, 0);
    const slack = slack1 + slack2;
    if (slack > 0) {
      const cut = Math.min(overflow, slack);
      y1 -= cut * (slack1 / slack);
      y2 -= cut;
    }
  }
  return { y: [0, y1, y2], height: Math.min(room, y2 + heights[2] + 8) };
}
