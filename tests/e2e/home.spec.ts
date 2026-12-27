import { expect, test } from "@playwright/test";
import catalog from "../../apps/site/src/data/games.json" with { type: "json" };

test("explore a room, find the example and reach the games in the catalog", async ({ page }) => {
  await page.goto("http://127.0.0.1:4174/");
  await expect(page.locator(".hero-posture")).toContainText("Convex + React");
  await expect(page.locator(".hero-posture")).toContainText("v0 APIs");
  await expect(page.locator(".hero-posture")).toBeInViewport();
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
  await expect(gallery).toContainText("Each game runs its own rooms.");
  await expect(gallery).not.toContainText("Double Take");
  for (const game of Object.values(catalog)) {
    for (const href of [game.href, game.source]) {
      await expect(gallery.locator(`a[href="${href}"]`)).toBeVisible();
    }
  }
  await page.locator(".hero").getByRole("link", { name: "Start building" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Start here");
});

for (const [width, height, cut] of [
  [320, 568, "tall"],
  [390, 844, "tall"],
  [1440, 900, "wide"],
] as const) {
  test(`launch film loads only on demand and releases the ${cut} cut at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const requests: string[] = [];
    page.on("request", (request) => {
      if (/\.(mp4|webm)$/.test(request.url())) requests.push(request.url());
    });
    await page.goto("http://127.0.0.1:4174/");
    expect(requests).toEqual([]);
    const ticket = page.getByRole("link", { name: /Watch the film/ });
    await ticket.press("Enter");
    const film = page.locator(".hero #film");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const player = film.locator("video");
    await expect(film).toBeInViewport({ ratio: 0.99 });
    await expect(player).toBeInViewport({ ratio: 0.99 });
    await expect(player).toHaveAttribute("playsinline", "");
    await expect(player).toHaveAttribute("controls", "");
    await expect(player).toHaveAttribute("poster", "/film/whos-in.webp");
    await expect(player).toHaveAttribute("src", new RegExp(`/whos-in-${cut}\\.(mp4|webm)$`));
    await expect
      .poll(async () => player.evaluate((video: HTMLVideoElement) => video.readyState))
      .toBeGreaterThanOrEqual(2);
    await expect
      .poll(async () => player.evaluate((video: HTMLVideoElement) => video.currentTime))
      .toBeGreaterThan(0);
    await expect(film.getByRole("link", { name: "Read transcript" })).toBeVisible();
    const bounds = await player.boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
    await film.getByRole("button", { name: "Back to poster" }).click();
    await expect(player).not.toBeVisible();
    await expect(player).not.toHaveAttribute("src");
    await expect(ticket).toBeFocused();
  });
}

test("integration tabs switch panels with keyboard and pointer", async ({ page }) => {
  await page.goto("http://127.0.0.1:4174/");
  const schema = page.getByRole("tab", { name: "Schema" });
  const startMatch = page.getByRole("tab", { name: "Start match" });
  await schema.press("ArrowRight");
  await expect(startMatch).toBeFocused();
  await expect(startMatch).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel")).toContainText("Inside your game mutation");
  await schema.click();
  await expect(page.getByRole("tabpanel")).toContainText("convex/schema.ts");
});

for (const width of [320, 1440]) {
  test(`the whole illustrated cover opens its game at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 840 });
    await page.emulateMedia({ reducedMotion: width === 320 ? "reduce" : "no-preference" });
    // Use a local response in the new tab so release checks are independent of the game servers.
    for (const game of Object.values(catalog)) {
      await page
        .context()
        .route(new URL(game.href).href, (route) =>
          route.fulfill({ status: 200, contentType: "text/html", body: game.name }),
        );
    }
    await page.goto("http://127.0.0.1:4174/#in-the-wild");
    for (const game of Object.values(catalog)) {
      const box = page.getByRole("article", { name: game.name });
      const art = box.getByRole("heading", { name: game.name });
      await art.evaluate((node) => node.scrollIntoView({ block: "center" }));
      await expect(box.getByText(game.parlor, { exact: true })).toBeVisible();
      await expect(box.getByText(game.players)).toBeVisible();
      await expect(box.getByRole("link", { name: /source/i })).toHaveAttribute("href", game.source);
      await expect(
        box.getByRole("link", { name: new RegExp(`^${game.name} .* Play`) }),
      ).toHaveAttribute("href", game.href);
      await expect(art.locator("img")).toHaveCount(3);
      await art.evaluate((node) =>
        Promise.all(Array.from(node.querySelectorAll("img"), (img) => img.decode())),
      );
      const opened = page.context().waitForEvent("page", { timeout: 5000 });
      if (width === 320) await art.tap();
      else await art.click();
      const destination = await opened;
      await expect(destination).toHaveURL(new URL(game.href).href);
      await destination.close();
    }
    if (width === 1440) {
      const heights = await page
        .locator("#in-the-wild .box")
        .evaluateAll((boxes) => boxes.map((box) => (box as HTMLElement).offsetHeight));
      expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  });
}

for (const [width, height] of [
  [320, 700],
  [390, 844],
  [1440, 900],
  [1600, 1000],
] as const) {
  test(`invitation controls stay put through a deal and rematch at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto("http://127.0.0.1:4174/");
    await page.evaluate(() => document.fonts.ready);
    const sketch = page.locator("[data-room-sketch]");
    const controls = sketch.getByRole("group");
    // Keep both the deal button and phase controls in view before measuring.
    await sketch.evaluate((card) => card.scrollIntoView({ block: "center", behavior: "instant" }));
    const position = () =>
      controls.evaluate((bar) => ({
        documentStart: performance.timeOrigin,
        scroll: window.scrollY,
        top: bar.getBoundingClientRect().top,
      }));
    const start = await position();
    await sketch.getByRole("button", { name: "Deal a new room code" }).click();
    await expect(sketch.locator("[data-room-status]")).toHaveText(/^Dealt /);
    expect(await position()).toEqual(start);
    for (const phase of ["Play", "Again", "Gather"]) {
      const button = controls.getByRole("button", { name: phase });
      await button.click();
      await expect(button).toHaveAttribute("aria-pressed", "true");
      expect(await position()).toEqual(start);
    }
  });
}
