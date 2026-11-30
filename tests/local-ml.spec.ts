import { test, expect } from "@playwright/test";

test("local ML is opt-in, model stays same-origin and Harper continues working", async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);
  const captured: { url: string; method: string; body: string | null }[] = [];
  context.on("request", (r) =>
    captured.push({ url: r.url(), method: r.method(), body: r.postData() }),
  );
  await page.goto("./");
  await expect(page.getByText("Harper · running on your device")).toBeVisible();
  const text =
    "The samples was analyzed by ELISA. The results indicates toxicity.";
  await page.getByRole("textbox", { name: "Document text" }).fill(text);
  await expect(page.getByText("Checking locally…")).not.toBeVisible();
  expect(captured.filter((r) => r.url.includes("ml-models/"))).toHaveLength(0);
  await page.getByRole("button", { name: "Check with local ML" }).click();
  await expect(page.getByText(/Local ML checked [0-9]+ sentences/)).toBeVisible(
    { timeout: 150_000 },
  );
  for (const req of captured) {
    expect(req.method).toBe("GET");
    expect(req.url + req.body).not.toContain(text);
    expect(new URL(req.url).origin).toBe("http://127.0.0.1:4173");
  }
  await expect(page.getByText("Harper · running on your device")).toBeVisible();
});
