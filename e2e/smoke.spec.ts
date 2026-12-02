import { expect, test } from "@playwright/test";

test.describe("CubeLens Phases 0-1 smoke suite", () => {
  test("home page renders Timer with scramble and zero console/page errors", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });

    await page.goto("/");
    const scramble = page.getByTestId("scramble-display");
    await expect(scramble).toBeVisible();
    await expect(scramble).not.toHaveText("Generating scramble...");
    await expect(page.getByTestId("timer-display")).toHaveText("0.00");
    expect(errors).toEqual([]);
  });

  test("spacebar records a solve, persists across reload, ignores input focus, and updates penalties", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.getByTestId("scramble-display")).not.toHaveText(
      "Generating scramble..."
    );

    // Spacebar inside session-name input must not arm or start timer (Review Focus #1)
    await page.getByRole("button", { name: "New session" }).click();
    const nameInput = page.getByPlaceholder("Session name");
    await nameInput.fill("Test Session");
    await page.keyboard.down("Space");
    await page.waitForTimeout(360);
    await page.keyboard.up("Space");
    await expect(page.getByTestId("timer-display")).toHaveText("0.00");
    await page.getByRole("button", { name: "Cancel session edit" }).click();

    // Hold Space >= 300ms -> release -> wait -> press Space to stop
    await page.keyboard.down("Space");
    await page.waitForTimeout(360);
    await page.keyboard.up("Space");
    await page.waitForTimeout(180);
    await page.keyboard.press("Space");

    await expect(page.getByTestId("stat-current-single")).not.toHaveText("—");
    const singleBeforeReload = await page.getByTestId("stat-current-single").textContent();
    expect(singleBeforeReload).not.toBe("0.00");

    // Reload and verify IndexedDB persistence
    await page.reload();
    await expect(page.getByTestId("stat-current-single")).toHaveText(
      singleBeforeReload!
    );

    // Toggle +2 and DNF on last solve
    await page.getByTestId("last-solve-plus2").click();
    await expect(page.getByTestId("timer-display")).toContainText("+");
    await page.getByTestId("last-solve-dnf").click();
    await expect(page.getByTestId("timer-display")).toHaveText("DNF");
    await expect(page.getByTestId("stat-current-single")).toHaveText("DNF");
  });

  test("Alg Library switches Full/2-Look, renders zero grid WebGL players, and persists learned status", async ({
    page,
  }) => {
    await page.goto("/library");
    const grid = page.getByTestId("alg-grid");
    await expect(grid.locator("button")).toHaveCount(57);
    // Zero twisty-player elements mounted on the grid (Review Focus #4)
    await expect(page.locator("twisty-player")).toHaveCount(0);

    // Toggle 2-Look -> 10 OLL cases
    await page.getByRole("radio", { name: "2-Look" }).click();
    await expect(grid.locator("button")).toHaveCount(10);

    // Switch to PLL -> 6 2-Look PLL cases
    await page.getByRole("radio", { name: "PLL" }).click();
    await expect(grid.locator("button")).toHaveCount(6);

    // Open T Perm detail drawer, mark Learned, reload and confirm persistence
    await page.getByTestId("alg-card-pll-t").click();
    const dialog = page.getByRole("dialog", { name: "T Perm" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("radio", { name: "Learned" }).click();
    await dialog.getByRole("button", { name: "Close drawer" }).click();

    await page.reload();
    await page.getByRole("radio", { name: "PLL" }).click();
    await expect(page.getByTestId("alg-card-pll-t")).toContainText("Learned");
  });

  test("Trainer generates setup scramble and reveals matching case", async ({
    page,
  }) => {
    await page.goto("/trainer");
    const setup = page.getByTestId("trainer-setup");
    await expect(setup).toBeVisible();
    await expect(setup).not.toBeEmpty();

    await page.getByTestId("trainer-reveal").click();
    await expect(page.getByTestId("trainer-case-name")).toBeVisible();
    await expect(page.getByTestId("trainer-alg")).not.toBeEmpty();
  });

  test("Stats and Settings routes load cleanly", async ({ page }) => {
    await page.goto("/stats");
    await expect(page.getByRole("heading", { name: "Stats" })).toBeVisible();
    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  });

  test("Alg Scanner navigates cleanly and recognizes PLL and OLL via tap-to-fix tiles", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });

    await page.goto("/");
    await page.getByRole("link", { name: "Alg Scanner" }).click();
    await expect(page.getByRole("heading", { name: "Alg Scanner" })).toBeVisible();

    // PLL: tap F1 twice (green->orange->blue) and R1 twice (orange->blue->red) -> H Perm
    await page.getByTestId("pll-tile-F1").click();
    await page.getByTestId("pll-tile-F1").click();
    await page.getByTestId("pll-tile-R1").click();
    await page.getByTestId("pll-tile-R1").click();

    await expect(page.getByTestId("scanner-case-name")).toHaveText("H Perm");
    await expect(page.getByTestId("scanner-alg")).toContainText("M2 U M2");

    // OLL: switch mode and tap U6, F2, R2, B2 -> OLL 27 (Sune)
    await page.getByRole("radio", { name: "OLL", exact: true }).click();
    await page.getByTestId("oll-tile-U6").click();
    await page.getByTestId("oll-tile-F2").click();
    await page.getByTestId("oll-tile-R2").click();
    await page.getByTestId("oll-tile-B2").click();

    await expect(page.getByTestId("scanner-case-name")).toHaveText("OLL 27 (Sune)");
    await expect(page.getByTestId("scanner-alg")).toContainText("R U R' U R U2 R'");

    // F2L: switch mode and select UFR:1 (White CW) + UB:0 (Front-match) -> F2L 4 (R U R')
    await page.getByRole("radio", { name: "F2L", exact: true }).click();
    await page
      .getByTestId("f2l-corner-slot")
      .getByRole("radio", { name: "UFR" })
      .click();
    await page
      .getByTestId("f2l-corner-ori")
      .getByRole("radio", { name: "White CW" })
      .click();
    await page
      .getByTestId("f2l-edge-slot")
      .getByRole("radio", { name: "UB" })
      .click();
    await page
      .getByTestId("f2l-edge-ori")
      .getByRole("radio", { name: "Front-match" })
      .click();

    await expect(page.getByTestId("scanner-case-name")).toHaveText("F2L 4");
    await expect(page.getByTestId("scanner-alg")).toContainText("R U R'");
    expect(errors).toEqual([]);
  });

  test("Timer Verify modal blocks Spacebar timer arming and closes cleanly without console errors", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });

    await page.goto("/");
    await expect(page.getByTestId("scramble-display")).not.toHaveText(
      "Generating scramble..."
    );

    await page.getByRole("button", { name: "Verify" }).click();
    const dialog = page.getByRole("dialog", { name: "Verify scramble" });
    await expect(dialog).toBeVisible();

    // Holding Spacebar while Verify modal is open must NOT arm or start the timer
    await page.keyboard.down("Space");
    await page.waitForTimeout(360);
    await page.keyboard.up("Space");
    await expect(page.getByTestId("timer-display")).toHaveText("0.00");

    // Escape closes modal cleanly
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    // Toggle Live guide on Timer: panel stays visible while timer runs via Spacebar
    const liveGuideBtn = page.getByRole("button", { name: "Live guide", exact: true });
    await liveGuideBtn.click();
    await expect(page.getByTestId("live-alg-guide")).toBeVisible();
    await page.keyboard.down("Space");
    await page.waitForTimeout(360);
    await page.keyboard.up("Space");
    await page.waitForTimeout(150);
    await expect(page.getByTestId("live-alg-guide")).toBeVisible();
    await page.keyboard.press("Space");
    await liveGuideBtn.click();
    await expect(page.getByTestId("live-alg-guide")).toBeHidden();

    expect(errors).toEqual([]);
  });
});
