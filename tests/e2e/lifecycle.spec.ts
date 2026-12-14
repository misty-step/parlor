import { expect, test, type Page } from "@playwright/test";

async function runAction(page: Page, action: string) {
  await page.getByTestId(action).click();
  await expect(page.getByTestId(`event-${action}`)).toBeVisible();
}

test("rehearses the locked party-room lifecycle", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("playground")).toBeVisible();
  await expect(page.getByTestId("room-code")).toHaveText("----");

  const soundToggle = page.getByTestId("sound-toggle");
  await expect(soundToggle).toBeVisible();
  await expect(soundToggle).toContainText("Sound on");
  await soundToggle.click();
  await expect(soundToggle).toContainText("Muted");
  await soundToggle.click();
  await expect(soundToggle).toContainText("Sound on");

  const createRoomButton = page.getByTestId("create-room");
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(createRoomButton).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 320, height: 568 });
  await expect(createRoomButton).toBeInViewport({ ratio: 1 });
  await page.getByText("Try another move").click();
  await page.getByTestId("start-cycle-one").click();
  await expect(page.getByRole("alert")).toContainText("Create room");
  await expect(page.getByTestId("scenario-progress")).toHaveText("0/8");
  await expect(createRoomButton).toHaveAttribute("data-cuelume-press");
  await expect(createRoomButton).toHaveAttribute("data-cuelume-release");
  await runAction(page, "create-room");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByTestId("room-stage")).toHaveText("Room is open");
  await expect(page.getByTestId("seat-1")).toContainText("Ari");
  await expect(page.getByTestId("room-code")).toHaveText("B7Q2");
  await expect(page.getByTestId("current-host")).toHaveText("Ari");

  await runAction(page, "add-second-player");

  await runAction(page, "start-cycle-one");
  await expect(page.getByTestId("cycle-number")).toHaveText("1");
  await expect(page.getByTestId("match-status")).toContainText("Match 1");
  await expect(page.getByTestId("seat-1")).toContainText("Ari");
  await expect(page.getByTestId("seat-2")).toContainText("Bea");

  await runAction(page, "add-late-spectator");
  await expect(page.getByTestId("room-stage")).toHaveText("Cal is watching");
  await expect(page.getByTestId("seat-3")).toHaveAttribute("aria-label", "Seat 3, open");

  await runAction(page, "make-host-stale");
  await expect(page.getByTestId("current-host")).toHaveText("Ari");

  await runAction(page, "migrate-host");
  await expect(page.getByTestId("current-host")).toHaveText("Bea");

  await runAction(page, "complete-match");
  await expect(page.getByTestId("envelope-status")).toHaveText("No match in progress");

  await expect(page.getByTestId("match-status")).toContainText("3 at the table");
  await expect(page.getByTestId("seat-2")).toContainText("Bea");
  await expect(page.getByTestId("cycle-number")).toHaveText("—");

  await runAction(page, "begin-cycle-two");
  await expect(page.getByTestId("cycle-number")).toHaveText("2");
  await expect(page.getByTestId("seat-1")).toHaveAttribute("aria-label", "Seat 1, open");
  await expect(page.getByTestId("seat-3")).toContainText("Cal");
  await expect(page.getByTestId("match-status")).toContainText("Match 2");
  await expect(page.getByTestId("event-ledger")).toContainText("8 moves");
  await page.getByRole("button", { name: "Start over" }).click();
  await expect(page.getByTestId("room-code")).toHaveText("----");
  await expect(page.getByTestId("scenario-progress")).toHaveText("0/8");
});
