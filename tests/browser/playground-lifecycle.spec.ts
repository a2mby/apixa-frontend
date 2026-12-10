import { expect, test } from "@playwright/test";

test("opens the requested example from a URL fragment", async ({ page }) => {
  await page.goto("/playground/#custom-operation");
  const example = page.getByRole("combobox", { name: "Example" });
  await expect(page.getByRole("combobox", { name: "Version" })).toHaveCount(0);
  await expect(example).toHaveValue("custom-operation");
  await page.evaluate(() => {
    window.location.hash = "traced-get";
  });
  await expect(example).toHaveValue("traced-get");
});

test("a successful run stays finished after its timeout window", async ({ page }) => {
  await page.clock.install();
  await page.goto("/playground/#mock-pets");
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.locator("#run-status")).toHaveText("Finished");
  await page.clock.fastForward(16_000);
  await expect(page.locator("#run-status")).toHaveText("Finished");
  await expect(page.locator("#run-result")).toContainText("Rex");
});
