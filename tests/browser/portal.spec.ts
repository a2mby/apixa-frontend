import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

// Read the manifest directly: Playwright's loader does not take JSON module imports.
const { release: pinned } = JSON.parse(
  readFileSync(new URL("../../publish-manifest.json", import.meta.url), "utf8"),
);
const release = {
  version: pinned.version as string,
  spec: `${pinned.npm.package}@${pinned.version}`,
  install: `npm install ${pinned.npm.package}@${pinned.version}`,
};

test("home explains the product and links to the docs", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Define the resource once");
  await expect(page.getByRole("link", { name: "Read the docs" })).toBeVisible();
  await expect(page.getByText(release.install).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Open the playground" })).toBeVisible();
  await expect(page.getByText("These are the thirteen calls")).toBeVisible();
  await expect(
    page.getByText("A matching path does not mean the backend implements that route."),
  ).toBeVisible();
  await expect(page.getByRole("list", { name: "Generated operations" }).getByRole("listitem")).toHaveCount(
    13,
  );
  const box = await page.locator("body").boundingBox();
  const width = page.viewportSize()?.width ?? 0;
  expect(box?.width ?? 0).toBeLessThanOrEqual(width + 1);
});

test("docs describe the pinned release and publish no prerelease channel", async ({ page }) => {
  await page.goto("/docs/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(release.version);
  await expect(page.getByText(release.install).first()).toBeVisible();
  await expect(page.getByRole("link", { name: `Apixa ${release.version}` }).first()).toBeVisible();
  await expect(page.locator('a[href*="/docs/next"]')).toHaveCount(0);
  const retired = await page.goto("/docs/next/");
  expect(retired?.status()).toBe(404);
});

test("the guides that ship with the release are routed", async ({ page }) => {
  for (const route of [
    "/docs/getting-started/install/",
    "/docs/features/middleware/",
    "/docs/migrations/v2-to-v3/",
    "/docs/reference/",
    "/docs/guide/",
  ]) {
    const response = await page.goto(route);
    expect(response?.status(), route).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
  await page.goto("/docs/getting-started/install/");
  await expect(page.locator("main")).toContainText("apixa");
});

test("search finds the mocking guide", async ({ page }) => {
  await page.goto("/docs/features/mocking/");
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

test("playground runs the pinned release bundle", async ({ page }) => {
  await page.goto("/playground/#mock-pets");
  await expect(page.getByText(release.spec).first()).toBeVisible();
  await expect(page.getByLabel("Version")).toHaveCount(0);
  // The island hydrates after the server-rendered button appears; retry until the click lands.
  await expect(async () => {
    await page.getByRole("button", { name: "Run", exact: true }).click();
    await expect(page.locator("#run-status")).not.toHaveText("Not run yet", { timeout: 1_000 });
  }).toPass({ timeout: 10_000 });
  await expect(page.locator("#run-status")).toHaveText("Finished", { timeout: 20_000 });
  await expect(page.locator("#run-result")).toContainText("Rex");
  await expect(page.locator("#run-operations")).toContainText("getAll");
  await expect(page.locator("#run-operations")).not.toContainText("getBySlug");
});

test("examples offer StackBlitz for the pinned release", async ({ page }) => {
  await page.goto("/examples/");
  await expect(
    page.getByRole("button", { name: `Open the ${release.version} project in StackBlitz` }).first(),
  ).toBeVisible();
  await expect(page.getByText(`Apixa ${release.version}.`).first()).toBeVisible();
});

test("changelog and architecture are reachable", async ({ page }) => {
  await page.goto("/changelog/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Changelog");
  await page.goto("/architecture/");
  await expect(page.getByRole("heading", { name: "Request lifecycle" })).toBeVisible();
  await expect(page.locator("#settings-result")).toContainText("1500", { timeout: 15_000 });
});

test("docs navigation reaches the API reference", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Read the docs" }).click();
  await expect(page).toHaveURL(/\/docs\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.locator("main").getByRole("link", { name: "API reference" }).click();
  await expect(page).toHaveURL(/\/docs\/reference\/$/);
  await expect(page.getByRole("heading", { level: 1, name: "API reference" })).toBeVisible();
});

test("playground loads the runner", async ({ page }) => {
  await page.goto("/playground/");
  await expect(page.getByRole("heading", { level: 1, name: "Playground" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Run", exact: true })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Example" })).toBeVisible();
  const frame = page.locator('iframe[title="Example runner"]');
  await expect(frame).toHaveAttribute("sandbox", "allow-scripts");
  await expect(frame).toHaveAttribute("referrerpolicy", "no-referrer");
});

test("homepage hero and primary links are visible at 390px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Define the resource once." })).toBeVisible();
  await expect(page.getByRole("link", { name: "Read the docs" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open the playground" })).toBeVisible();
  await expect(page.getByText(release.install).first()).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Primary" });
  await expect(nav.getByRole("link", { name: "Docs" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Playground" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Examples" })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
});

test("unknown paths use the site 404 page", async ({ page }) => {
  const response = await page.goto("/this-page-is-not-on-the-site/");
  expect(response?.status()).toBe(404);
  await expect(page).toHaveTitle("Page not found — Apixa");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("That page is not on this site.");
  await page.locator("main").getByRole("link", { name: "docs", exact: true }).click();
  await expect(page).toHaveURL(/\/docs\/$/);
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
