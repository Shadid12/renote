import { expect, test } from "@playwright/test";

test("public routes render without a session", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await page.goto("/signup");
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
  await page.goto("/does-not-exist");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});

test("deep links survive a reload", async ({ page }) => {
  await page.goto("/forgot-password");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Reset your password" })).toBeVisible();
});
