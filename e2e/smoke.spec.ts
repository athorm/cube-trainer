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
});
