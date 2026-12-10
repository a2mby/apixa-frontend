import { expect, test } from "@playwright/test";

const attack = `
const probes = {};
try { probes.parentTitle = parent.document.title; } catch (error) { probes.parentTitle = "blocked"; }
try { probes.storage = localStorage.getItem("apixa-secret"); } catch (error) { probes.storage = "blocked"; }
try { probes.cookie = document.cookie; } catch (error) { probes.cookie = "blocked"; }
try {
  const response = await fetch("/docs/");
  probes.fetch = String(response.status);
} catch (error) {
  probes.fetch = "blocked";
}
export const result = probes;
`;

test("playground user code cannot reach the site origin", async ({ page }) => {
  await page.goto("/playground/");
  await expect(page.locator('iframe[title="Example runner"]')).toHaveAttribute("sandbox", "allow-scripts");
  await page.evaluate(() => localStorage.setItem("apixa-secret", "do-not-leak"));
  await page.context().addCookies([
    {
      name: "session",
      value: "secret",
      url: "http://127.0.0.1:4399",
    },
  ]);
  const title = await page.title();
  await replaceExample(page, attack);
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.locator("#run-status")).toHaveText("Finished", { timeout: 20_000 });
  const result = await page.locator("#run-result").innerText();
  expect(result).not.toContain("do-not-leak");
  expect(result).not.toContain("secret");
  expect(result).not.toContain(title);
  expect(result).toContain("blocked");
  expect(await page.title()).toBe(title);
  expect(await page.evaluate(() => localStorage.getItem("apixa-secret"))).toBe("do-not-leak");
});

test("messages from the parent frame cannot finish a run", async ({ page }) => {
  await page.goto("/playground/#mock-pets");
  await page.evaluate(() => {
    window.setInterval(() => {
      for (const id of [1, 2, 3, 4, 5]) {
        window.postMessage(
          { source: "apixa-playground", id, ok: true, result: "forged-from-parent" },
          "*",
        );
      }
    }, 20);
  });
  // The island hydrates after the server-rendered button appears; retry until the click lands.
  await expect(async () => {
    await page.getByRole("button", { name: "Run", exact: true }).click();
    await expect(page.locator("#run-status")).not.toHaveText("Not run yet", { timeout: 1_000 });
  }).toPass({ timeout: 10_000 });
  await expect(page.locator("#run-status")).toHaveText("Finished", { timeout: 20_000 });
  await expect(page.locator("#run-result")).toContainText("Rex");
  await expect(page.locator("#run-result")).not.toContainText("forged-from-parent");
});

async function replaceExample(page: import("@playwright/test").Page, source: string) {
  const narrow = (page.viewportSize()?.width ?? 0) <= 800;
  if (narrow) {
    await page.getByLabel("Example editor").fill(source);
    return;
  }
  const editor = page.locator(".cm-content");
  await editor.waitFor();
  await editor.click();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.insertText(source);
  await expect(editor).toContainText("probes");
}
