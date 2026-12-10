import { expect, test } from "@playwright/test";

test("opens the requested example from a URL fragment", async ({ page }) => {
  await page.goto("/playground/#custom-operation");
  const example = page.getByRole("combobox", { name: "Example" });
  await expect(page.getByRole("combobox", { name: "Version" })).toHaveCount(0);
  // The example picker is a Base UI Select (a button), so check the selection it shows.
  await expect(example).toHaveText(/Custom read beside the built-ins/);
  await page.evaluate(() => {
    window.location.hash = "traced-get";
  });
  await expect(example).toHaveText(/See the request a transport receives/);
});

test("a successful run stays finished after its timeout window", async ({ page }) => {
  await page.clock.install();
  await page.goto("/playground/#mock-pets");
  // The island hydrates after the server-rendered button appears; retry until the click lands.
  await expect(async () => {
    await page.getByRole("button", { name: "Run", exact: true }).click();
    await expect(page.locator("#run-status")).not.toHaveText("Not run yet", { timeout: 1_000 });
  }).toPass({ timeout: 10_000 });
  await expect(page.locator("#run-status")).toHaveText("Finished");
  await page.clock.fastForward(16_000);
  await expect(page.locator("#run-status")).toHaveText("Finished");
  await expect(page.locator("#run-result")).toContainText("Rex");
});

test("a result for a different run id cannot replace the current one", async ({ page }) => {
  await page.goto("/playground/#mock-pets");
  await replaceExample(
    page,
    `parent.postMessage({ source: "apixa-playground", id: 2, ok: true, result: "stale-into-next" }, "*");
export const result = "first-run";
`,
    "first-run",
  );
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.locator("#run-status")).toHaveText("Finished", { timeout: 20_000 });
  await expect(page.locator("#run-result")).toContainText("first-run");
  await expect(page.locator("#run-result")).not.toContainText("stale-into-next");
});

test("a run that never finishes reports the timeout and ignores a late result", async ({ page }) => {
  await page.clock.install();
  await page.goto("/playground/#mock-pets");
  await replaceExample(page, `await new Promise(() => {}); export const result = "late";`, "late");
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect
    .poll(() => page.locator('iframe[title="Example runner"]').evaluate((frame) => frame.srcdoc.length))
    .toBeGreaterThan(100);
  await page.clock.fastForward(16_000);
  await expect(page.locator("#run-status")).toHaveText("Failed");
  await expect(page.locator(".error")).toContainText("15 seconds");
  const child = page.frames().find((frame) => frame.parentFrame() === page.mainFrame());
  expect(child).toBeTruthy();
  await child?.evaluate(() => {
    parent.postMessage({ source: "apixa-playground", id: 1, ok: true, result: "late-result" }, "*");
  });
  await expect(page.locator("#run-status")).toHaveText("Failed");
  await expect(page.locator("#run-result")).not.toContainText("late-result");
});

test("reset cancels the timeout and restores the example", async ({ page }) => {
  await page.clock.install();
  await page.goto("/playground/#mock-pets");
  await replaceExample(page, `await new Promise(() => {}); export const result = "nope";`, "nope");
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect
    .poll(() => page.locator('iframe[title="Example runner"]').evaluate((frame) => frame.srcdoc.length))
    .toBeGreaterThan(100);
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(page.locator("#run-status")).toHaveText("Not run yet");
  await page.clock.fastForward(16_000);
  await expect(page.locator("#run-status")).toHaveText("Not run yet");
  await expect(page.getByLabel("Example editor")).toContainText("Rex");
});

test("a syntax error is reported without leaving the playground", async ({ page }) => {
  await page.goto("/playground/#mock-pets");
  await replaceExample(page, "export const result = ;", "result");
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.locator("#run-status")).toHaveText("Failed", { timeout: 20_000 });
  await expect(page.locator(".error")).not.toHaveText("");
  await expect(page.getByRole("heading", { level: 1, name: "Playground" })).toBeVisible();
});

async function replaceExample(page: import("@playwright/test").Page, source: string, snippet: string) {
  const narrow = (page.viewportSize()?.width ?? 0) <= 800;
  if (narrow) {
    // The desktop editor renders until the viewport effect runs. Wait for the textarea it swaps in.
    const editor = page.locator("textarea.editor");
    await editor.waitFor();
    await expect(async () => {
      await editor.evaluate((element, value) => {
        const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
        if (!setter) throw new Error("missing textarea value setter");
        setter.call(element, value);
        element.dispatchEvent(new Event("input", { bubbles: true }));
      }, source);
      await expect(editor).toHaveValue(source, { timeout: 1_000 });
    }).toPass({ timeout: 10_000 });
    return;
  }
  const editor = page.locator(".cm-content");
  await editor.waitFor();
  await editor.click();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.insertText(source);
  await expect(editor).toContainText(snippet);
}
