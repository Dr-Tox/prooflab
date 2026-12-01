import { test, expect } from "@playwright/test";

test("dark theme is enabled by default and light preference survives a reload", async ({
  page,
}) => {
  await page.goto("./");
  await expect(page.getByText("Harper · running on your device")).toBeVisible();
  await expect(page.locator("body")).toHaveClass(/prooflab-dark/);
  const theme = page.locator(".theme-toggle");
  await expect(theme).toHaveText("☀ Light theme");
  await theme.click();
  await expect(page.locator("body")).not.toHaveClass(/prooflab-dark/);
  await page.reload();
  await expect(page.locator("body")).not.toHaveClass(/prooflab-dark/);
  await page.locator(".theme-toggle").click();
  await expect(page.locator("body")).toHaveClass(/prooflab-dark/);
});

test("focus shows only the manuscript, preserves text and has an accessible exit on desktop and mobile", async ({
  page,
}) => {
  await page.goto("./");
  await expect(page.getByText("Harper · running on your device")).toBeVisible();
  const editor = page.getByRole("textbox", { name: "Document text" });
  await editor.fill("The samples were analyzed.");
  for (const width of [1200, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await page.locator(".focus-toggle").click();
    await expect(page.locator(".workspace")).toHaveClass(/focus-mode/);
    await expect(page.locator(".analysis")).toBeHidden();
    await expect(page.locator(".toolbar")).toBeHidden();
    await expect(page.locator(".editor-card .card-heading")).toBeHidden();
    await expect(editor).toBeVisible();
    await expect(editor).toContainText("The samples were analyzed.");
    await expect(page.locator(".focus-toggle")).toHaveText("Show suggestions");
    await expect(page.locator(".workspace")).toHaveCSS("position", "fixed");
    await page.keyboard.press("Escape");
    await expect(page.locator(".workspace")).not.toHaveClass(/focus-mode/);
    await expect(editor).toContainText("The samples were analyzed.");
  }
});

test("automatic ML is opt-in, shows ON/OFF and rechecks a changed manuscript", async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);
  const captured: { url: string; method: string; body: string | null }[] = [];
  context.on("request", (request) => {
    captured.push({
      url: request.url(),
      method: request.method(),
      body: request.postData(),
    });
  });
  await page.goto("./");
  await expect(page.getByText("Harper · running on your device")).toBeVisible();
  const editor = page.getByRole("textbox", { name: "Document text" });
  const toggle = page.locator(".auto-ml-toggle");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(toggle).toContainText("ML auto: OFF");
  const first = "The method is based in the published protocol.";
  await editor.fill(first);
  await expect(page.getByText("Harper · running on your device")).toBeVisible();
  expect(captured.filter((r) => r.url.includes("ml-models/"))).toHaveLength(0);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(toggle).toContainText("ML auto: ON");
  await expect(page.getByText(/Local ML checked [0-9]+ sentences/)).toBeVisible(
    { timeout: 150_000 },
  );
  const second = "The results was based in the same protocol.";
  await editor.fill(second);
  await expect(page.getByText(/Local ML checked [0-9]+ sentences/)).toBeVisible(
    { timeout: 150_000 },
  );
  await toggle.click();
  await expect(toggle).toContainText("ML auto: OFF");
  for (const r of captured) {
    expect(r.method).toBe("GET");
    expect(r.url + (r.body ?? "")).not.toContain(first);
    expect(r.url + (r.body ?? "")).not.toContain(second);
    expect(new URL(r.url).origin).toBe(new URL(page.url()).origin);
  }
});
