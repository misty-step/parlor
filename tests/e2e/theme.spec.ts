import { expect, test, type Page } from "@playwright/test";

test.use({ baseURL: "http://127.0.0.1:4174" });

// WCAG relative luminance of a computed rgb() color.
function luminance(color: string) {
  const [r, g, b] = (color.match(/[\d.]+/g) ?? []).slice(0, 3).map((value) => {
    const channel = Number(value) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string) {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

// Colors ease between appearances; read them once the measured elements settle.
async function appearance(page: Page, linkSelector: string) {
  const colors = await page.evaluate(async (selector) => {
    const link = document.querySelector(selector)!;
    const code = document.querySelector("pre.astro-code");
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await Promise.all(
      [document.body, link, code]
        .flatMap((element) => element?.getAnimations() ?? [])
        .map((animation) => animation.finished.catch(() => undefined)),
    );
    return {
      background: getComputedStyle(document.body).backgroundColor,
      text: getComputedStyle(document.body).color,
      link: getComputedStyle(link).color,
      code: code ? getComputedStyle(code).backgroundColor : null,
    };
  }, linkSelector);
  return {
    page: luminance(colors.background),
    text: contrast(colors.text, colors.background),
    link: contrast(colors.link, colors.background),
    code: colors.code === null ? null : luminance(colors.code),
  };
}

for (const [path, link] of [
  ["/", ".text-link"],
  ["/docs/getting-started/", ".prose a:not(.heading-anchor)"],
  ["/privacy/", ".prose a:not(.heading-anchor)"],
  ["/terms/", ".prose a:not(.heading-anchor)"],
]) {
  test(`follows the system appearance on ${path}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto(path);
    const loaded = await page.evaluate(() => performance.timeOrigin);

    const dark = await appearance(page, link);
    expect(dark.page).toBeLessThan(0.05);
    expect(dark.text).toBeGreaterThanOrEqual(4.5);
    expect(dark.link).toBeGreaterThanOrEqual(4.5);
    if (dark.code !== null) expect(dark.code).toBeLessThan(0.05);

    await page.emulateMedia({ colorScheme: "light" });
    const light = await appearance(page, link);
    expect(light.page).toBeGreaterThan(0.78);
    expect(light.page).toBeCloseTo(path === "/" ? 0.8 : 0.86, 1);
    expect(light.text).toBeGreaterThanOrEqual(4.5);
    expect(light.link).toBeGreaterThanOrEqual(4.5);
    if (light.code !== null) expect(light.code).toBeGreaterThan(0.78);

    expect(await page.evaluate(() => performance.timeOrigin)).toBe(loaded);
  });
}

test("an explicit preference follows the visitor to the guide and can return to system", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  const toggle = page.locator("#appearance");
  await toggle.click();
  await toggle.click();
  await expect(page.locator("html")).toHaveAttribute("data-look", "dark");
  await page.locator(".hero").getByRole("link", { name: "Start building" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-look", "dark");
  await toggle.click();
  await expect(page.locator("html")).toHaveAttribute("data-look", "light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveAttribute("data-look", "dark");
});

test("dark mode PLAY tiles and copy confirmation maintain clear WCAG contrast", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  const tileColors = await page
    .locator(".join-symbol span")
    .first()
    .evaluate((el) => {
      const style = getComputedStyle(el);
      const section = getComputedStyle(el.closest("section")!);
      return {
        bg: style.backgroundColor,
        fg: style.color,
        borderColor: style.borderTopColor,
        borderWidth: style.borderTopWidth,
        sectionBg: section.backgroundColor,
      };
    });
  expect(tileColors.borderWidth).not.toBe("0px");
  expect(contrast(tileColors.fg, tileColors.bg)).toBeGreaterThanOrEqual(7);
  expect(contrast(tileColors.borderColor, tileColors.sectionBg)).toBeGreaterThanOrEqual(2);

  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/docs/installation/");
    const copyBtn = page.locator(".sample .sample-tools button").nth(1);
    await copyBtn.hover();
    await copyBtn.click();
    await expect(copyBtn).toHaveAttribute("data-copied", "");
    const { fg, bg } = await copyBtn.evaluate(async (el) => {
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      await Promise.all(el.getAnimations().map((animation) => animation.finished.catch(() => {})));
      const s = getComputedStyle(el);
      return { fg: s.color, bg: s.backgroundColor };
    });
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
  }
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`Four Seats specimens match the invitation in ${colorScheme} mode`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.goto("/design/");
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );

    const ink = await page.locator("h1").evaluate((title) => getComputedStyle(title).color);
    const mark = page.locator(".kit-scale-specimens .brand-mark").first();
    await expect(mark).toHaveCSS("color", ink);
    await expect(mark.locator("circle").nth(1)).not.toHaveCSS("fill", ink);
    await expect(page.locator(".kit-display-sample")).toHaveCSS("font-weight", "400");

    const motion = await page.locator(".kit-motion-list > div").evaluateAll((rows) => {
      const styles = getComputedStyle(document.documentElement);
      return rows.map((row) => ({
        value: row.querySelector("dd span")!.textContent,
        token: styles.getPropertyValue(row.querySelector("dt code")!.textContent).trim(),
      }));
    });
    expect(motion).toHaveLength(4);
    for (const { value, token } of motion) {
      expect(token).not.toBe("");
      expect(value).toBe(token);
    }

    const tile = page.locator(".code-tile").first();
    await expect(tile).toHaveCSS("box-shadow", /0px 3px 0px 0px$/);
    await tile.hover();
    await expect(tile).toHaveCSS("box-shadow", /0px 1px 0px 0px$/);

    await page.goto("/");
    await expect(tile).toHaveCSS("box-shadow", /0px 3px 0px 0px$/);
    await page.locator('[data-phase-button="match"]').press("Enter");
    await expect(tile).toHaveCSS("box-shadow", /0px 1px 0px 0px$/);
    const eye = await page.locator("[data-late-player] svg").evaluate((icon) => {
      const style = getComputedStyle(icon);
      return { stroke: style.stroke, background: style.backgroundColor };
    });
    expect(contrast(eye.stroke, eye.background)).toBeGreaterThanOrEqual(3);
    await page.locator('[data-phase-button="rematch"]').press("Enter");
    await expect(tile).toHaveCSS("box-shadow", /0px 3px 0px 0px$/);
  });
}
