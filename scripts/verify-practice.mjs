import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";

// Only probe a local rehearsal or the dedicated Worker. Never follow a redirect
// to another site or let a browser request escape the simulated visitor's fence.
const [origin, revision] = process.argv.slice(2);
assert.match(
  origin,
  /^http:\/\/127\.0\.0\.1:\d+$|^https:\/\/parlor-practice\.[a-z0-9-]+\.workers\.dev$/,
);
if (origin.startsWith("https:")) assert.match(revision, /^[0-9a-f]{40}$/);

const browser = await chromium.launch({
  args: [`--host-resolver-rules=MAP * ~NOTFOUND,EXCLUDE ${new URL(origin).hostname}`],
});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
  const problems = [];
  await page.route("**/*", (route) => {
    if (new URL(route.request().url()).origin === origin) return route.continue();
    problems.push("External request");
    return route.abort();
  });
  page.on("response", (response) => {
    if (response.headers()["practice-copy"] !== "invented data") {
      problems.push(`Missing Practice-Copy on ${new URL(response.url()).pathname}`);
    }
  });

  async function probe(path, status, options = {}) {
    const response = await page.request.fetch(origin + path, { ...options, maxRedirects: 0 });
    assert.equal(response.status(), status, path);
    assert.equal(response.headers()["practice-copy"], "invented data", path);
    return response;
  }

  const health = await (await probe("/api/health", 200)).json();
  assert.equal(health.environment, "preview");
  if (revision) assert.equal(health.release, revision);
  await probe("/", 200, { method: "HEAD" });
  await probe("/missing-page", 404);
  await probe("/film/whos-in-wide.mp4", 206, { headers: { Range: "bytes=0-1" } });
  const redirect = await probe("/docs", 302);
  assert.equal(
    new URL(redirect.headers().location, origin).href,
    origin + "/docs/getting-started/",
  );
  await probe("/docs/getting-started/", 200);

  await page.goto(origin);
  await page.getByRole("link", { name: "Try a room" }).click();
  for (const move of [
    "create-room",
    "add-second-player",
    "start-cycle-one",
    "add-late-spectator",
    "make-host-stale",
    "migrate-host",
    "complete-match",
    "begin-cycle-two",
  ]) {
    await page.getByTestId(move).click();
  }
  await expect(page.getByTestId("current-host")).toHaveText("Bea");
  await expect(page.getByTestId("seat-3")).toContainText("Cal");
  await page.reload();
  await expect(page.getByTestId("room-code")).toHaveText("----");
  assert.deepEqual(problems, []);
  console.log(`Verified practice copy at ${origin} (${health.release})`);
} finally {
  await browser.close();
}
