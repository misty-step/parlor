import { expect, test } from "@playwright/test";

test.use({ baseURL: "http://127.0.0.1:4174" });

test("footer links reach standalone Privacy Policy and Terms of Service pages", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");

  const footer = page.locator("footer.site-footer");
  const privacyLink = footer.getByRole("link", { name: "Privacy Policy" });
  const termsLink = footer.getByRole("link", { name: "Terms of Service" });
  await expect(privacyLink).toBeVisible();
  await expect(termsLink).toBeVisible();

  await privacyLink.click();
  await expect(page).toHaveURL(/\/privacy\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Privacy Policy");
  await expect(page.locator("main")).toContainText("Misty Step");
  await expect(page.locator("main")).toContainText("hello@mistystep.io");
  await expect(page.locator("main")).toContainText("30 days");
  await expect(page.locator("main")).toContainText("Zero user accounts");

  await page.locator("main").getByRole("link", { name: "Terms of Service" }).first().click();
  await expect(page).toHaveURL(/\/terms\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Terms of Service");
  await expect(page.locator("main")).toContainText("State of Tennessee, USA");
  await expect(page.locator("main")).toContainText("MIT License");
  await expect(page.locator("main")).toContainText("hello@mistystep.io");
});

for (const [route, expectedHeading] of [
  ["/privacy", "Privacy Policy"],
  ["/terms", "Terms of Service"],
] as const) {
  test(`direct request to ${route} returns standalone page without 404`, async ({ page }) => {
    const response = await page.goto(route);
    expect(response?.status()).toBe(200);
    await expect(page).toHaveURL(new RegExp(`${route}/$`));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(expectedHeading);
  });
}

for (const width of [320, 390, 1280]) {
  for (const route of ["/privacy/", "/terms/"]) {
    test(`${route} has zero horizontal overflow and usable touch targets at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(route);

      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(scrollWidth).toBeLessThanOrEqual(width);

      if (width <= 390) {
        const footerPrivacy = page.locator("footer.site-footer").getByRole("link", {
          name: "Privacy Policy",
        });
        const footerTerms = page.locator("footer.site-footer").getByRole("link", {
          name: "Terms of Service",
        });
        const pBox = await footerPrivacy.boundingBox();
        const tBox = await footerTerms.boundingBox();
        expect(pBox!.height).toBeGreaterThanOrEqual(44);
        expect(tBox!.height).toBeGreaterThanOrEqual(44);

        const tocSummary = page.locator(".legal-toc-mobile summary");
        await expect(tocSummary).toBeVisible();
        await tocSummary.click();
        await expect(page.locator(".legal-toc-mobile")).toHaveAttribute("open", "");
      }
    });
  }
}
