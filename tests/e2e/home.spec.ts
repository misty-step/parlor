import { expect, test } from "@playwright/test";
import catalog from "../../apps/site/src/data/games.json" with { type: "json" };

test("explore a room, find the example and reach the games in the catalog", async ({ page }) => {
  await page.goto("http://127.0.0.1:4174/");
  await page.getByRole("button", { name: "Search documentation" }).click();
  const query = page.getByRole("searchbox");
  await query.fill("first tap");
  await query.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const sketch = page.locator("[data-room-sketch]");
  const deal = sketch.getByRole("button", { name: "Deal a new room code" });
  const code = sketch.locator("[data-room-code]");
  const initial = await code.getAttribute("aria-label");
  await deal.click();
  await expect(code).not.toHaveAttribute("aria-label", initial!);
  const dealt = await code.getAttribute("aria-label");
  await sketch.getByRole("button", { name: "Play" }).click();
  await expect(deal).toBeDisabled();
  await expect(sketch.locator("[data-room-status]")).toContainText("Jo watches");
  await sketch.getByRole("button", { name: "Again" }).click();
  await expect(sketch.locator("[data-open-seat-label]")).toContainText("Jo");
  await expect(code).toHaveAttribute("aria-label", dealt!);

  const gallery = page.locator("#in-the-wild");
  for (const game of Object.values(catalog)) {
    for (const href of [game.href, game.source]) {
      await expect(gallery.locator(`a[href="${href}"]`)).toBeVisible();
    }
  }
  await page.locator(".hero").getByRole("link", { name: "Run First Tap" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Run First Tap");
});
