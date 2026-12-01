import { test, expect } from "@playwright/test";
test("personal writing style persists, suggests edits and imports CSV", async ({
  page,
}) => {
  await page.goto("./");
  await expect(page.getByText("Harper · running on your device")).toBeVisible();
  await page.getByRole("button", { name: /My Writing Style/ }).click();
  await page
    .getByRole("textbox", { name: "Original style phrase" })
    .fill("It is important to note that");
  await page
    .getByRole("textbox", { name: "Preferred style phrase" })
    .fill("Notably");
  await page.getByRole("button", { name: "Add Style Example" }).click();
  await expect(
    page.getByText("It is important to note that", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Editor/ }).click();
  await page
    .getByRole("textbox", { name: "Document text" })
    .fill("It is important to note that the result was unchanged.");
  await expect(
    page.getByText("Your saved writing preference.", { exact: false }),
  ).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: /My Writing Style/ }).click();
  await expect(
    page.getByText("It is important to note that", { exact: true }),
  ).toBeVisible();
  await page
    .getByLabel("Import style pairs")
    .setInputFiles({
      name: "styles.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        'original,preferred,section\n"The obtained results","These results","Discussion"',
      ),
    });
  await expect(
    page.getByText("The obtained results", { exact: true }),
  ).toBeVisible();
});
