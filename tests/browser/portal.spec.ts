import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("home explains the product and links to both doc channels", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Define the resource once");
  await expect(page.getByRole("link", { name: "Read the Stable docs" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Next docs" }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Open the playground" })).toBeVisible();
  const box = await page.locator("body").boundingBox();
  const width = page.viewportSize()?.width ?? 0;
  expect(box?.width ?? 0).toBeLessThanOrEqual(width + 1);
});

test("stable and next are different documents", async ({ page }) => {
  await page.goto("/docs/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("2.0.0");
  await page.getByRole("link", { name: "Next 3.0.0-rc.1" }).click();
  await expect(page).toHaveURL(/\/docs\/next\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("3.0.0-rc.1");
});

test("search finds the mocking guide on next", async ({ page }) => {
  await page.goto("/docs/next/features/mocking/");
  await page.getByRole("button", { name: /search/i }).click();
  const dialog = page.getByRole("dialog", { name: "Search" });
  await expect(dialog).toBeVisible();
  await dialog.locator("input").fill("mock");
  await expect(dialog.getByRole("link", { name: /mock/i }).first()).toBeVisible();
});

test("external links open in a new tab", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "GitHub" }).first()).toHaveAttribute(
    "target",
    "_blank",
  );
  await page.goto("/docs/");
  const docsGitHub = page.getByRole("link", { name: "GitHub" });
  await expect(docsGitHub).toHaveAttribute("target", "_blank");
  await expect(docsGitHub).toHaveAttribute("rel", /noopener/);
});

test("the code editor follows the site theme", async ({ page }, testInfo) => {
  await page.addInitScript(() => localStorage.setItem("starlight-theme", "dark"));
  await page.goto("/playground/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const editor = page.locator(testInfo.project.name === "mobile" ? "textarea.editor" : ".cm-editor");
  await editor.waitFor();
  await expect
    .poll(() =>
      editor.evaluate((node) => {
        const surface = node.querySelector(".cm-scroller") ?? node;
        return getComputedStyle(surface).backgroundColor;
      }),
    )
    .not.toBe("rgb(255, 255, 255)");
});

test("theme control switches the document theme", async ({ page }) => {
  await page.goto("/");
  const before = await page.locator("html").getAttribute("data-theme");
  await page.getByRole("button", { name: "Switch theme" }).click();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", before ?? "");
});

test("playground runs Next and Stable bundles", async ({ page }) => {
  await page.goto("/playground/#mock-pets");
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.locator("#run-status")).toHaveText("Finished", { timeout: 20_000 });
  await expect(page.locator("#run-result")).toContainText("Rex");

  await page.getByLabel("Version").selectOption("stable");
  await expect
    .poll(async () => {
      const editor = page.getByLabel("Example editor");
      return editor.evaluate((node) =>
        node instanceof HTMLTextAreaElement ? node.value : (node.textContent ?? ""),
      );
    })
    .toContain("operations");
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.locator("#run-status")).toHaveText("Finished", { timeout: 20_000 });
  await expect(page.locator("#run-result")).toContainText("Rex");
  await expect(page.locator("#run-operations")).toContainText("getBySlug");
});

test("changelog and architecture are reachable", async ({ page }) => {
  await page.goto("/changelog/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Changelog");
  await page.goto("/architecture/");
  await expect(page.getByRole("heading", { name: "Request lifecycle" })).toBeVisible();
  await expect(page.locator("#settings-result")).toContainText("1500", { timeout: 15_000 });
});

test("pages have no serious accessibility violations", async ({ page }) => {
  for (const path of ["/", "/docs/", "/playground/"]) {
    await page.goto(path);
    const results = await new AxeBuilder({ page }).analyze();
    const serious = results.violations.filter((violation) =>
      ["serious", "critical"].includes(violation.impact ?? ""),
    );
    expect(serious, JSON.stringify(serious, null, 2)).toEqual([]);
  }
});
