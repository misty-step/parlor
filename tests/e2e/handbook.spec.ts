import { expect, test } from "@playwright/test";

test.use({ baseURL: "http://127.0.0.1:4174" });

test("search takes exact function names to their API signatures, including on the same page", async ({
  page,
}) => {
  await page.goto("/docs/getting-started/");
  for (const name of ["beginMatch", "createRoom"]) {
    await page.keyboard.press("Control+k");
    const query = page.getByRole("searchbox");
    await query.fill(name + "()");
    const link = page.locator(".search-results a").first();
    await expect(link).toHaveAttribute("href", `/docs/api/#fn-${name}`);
    await query.press("Enter");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const target = page.locator(".prose code:target");
    await expect(target).toContainText(name + "(");
    await expect(target).toBeInViewport();
    await expect.poll(async () => (await target.boundingBox())!.y).toBeGreaterThan(108);
  }
});

test("the compact outline reaches setup and wrapping preserves the copied command", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/docs/getting-started/");
  await page
    .locator(".prose")
    .getByRole("link", { name: /Run First Tap/ })
    .click();
  await page.locator(".docs-rail summary").click();
  await page.locator('.toc-link[href="#2-start-the-local-backend"]').click();
  await expect(page.locator(".docs-rail")).not.toHaveAttribute("open");
  const block = page.locator(".sample").nth(1);
  await expect(block).toBeInViewport();
  const command = await block.locator("code").textContent();
  expect(command).toContain("CONVEX_AGENT_MODE=anonymous");
  const wrap = block.getByRole("button", { name: "Wrap lines" });
  await expect(wrap).toHaveAttribute("aria-pressed", "true");
  await wrap.click();
  await expect(wrap).toHaveAttribute("aria-pressed", "false");
  await block.getByRole("button", { name: "Copy code" }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(command);
  await page.locator(".docs-sidebar summary").click();
  await page
    .getByRole("navigation", { name: "Documentation", exact: true })
    .getByText("API reference")
    .click();
  await expect(page.locator("h1")).toHaveText("API reference");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("cold API links stay clear of the compact toolbar after reflow and reload", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
  await page.goto("/docs/api/#fn-beginMatch");
  for (const reload of [false, true]) {
    if (reload) await page.reload();
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    const signature = page.locator("code:target");
    await expect(signature).toBeInViewport();
    await expect
      .poll(async () => (await signature.locator("xpath=ancestor::tr").boundingBox())!.y)
      .toBeGreaterThan(108);
  }
});
