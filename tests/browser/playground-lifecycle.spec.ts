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
