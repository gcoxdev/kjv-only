import { expect, test, type Page } from "@playwright/test";

test.use({ serviceWorkers: "block" });

async function selectWord(page: Page, panel: string, verse: number, word: string) {
  if ((page.viewportSize()?.width ?? 1200) < 768) {
    const close = page.getByRole("button", { name: "Close Sidebar", exact: true });
    if (await close.isVisible()) await close.click();
  }
  await page.getByLabel(`${panel} panel`, { exact: true }).locator(`[data-verse-number="${verse}"]`).last()
    .getByRole("button", { name: `Details for ${word}`, exact: true }).click();
}

async function checkPerson(page: Page, name: string) {
  const trigger = page.getByRole("button", { name: "Genealogy", exact: true });
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  const genealogy = trigger.locator('xpath=ancestor::*[@data-slot="accordion-item"][1]');
  await genealogy.getByRole("button", { name: "View Tree", exact: true }).first().click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog.getByText(`Focused on ${name}.`, { exact: false })).toBeVisible();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
}

for (const width of [375, 1200]) for (const word of ["Jesus", "Christ"]) {
  test(`${word} opens Jesus' genealogy from a cold Matthew 1 at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto("/#tab=0&tabs=h&layout=Matthew%201:MAT.1");
    await selectWord(page, "Matthew 1", 1, word);
    await checkPerson(page, "Jesus Christ");
    await selectWord(page, "Matthew 1", 17, "Christ");
    await checkPerson(page, "Jesus Christ");
    await selectWord(page, "Matthew 1", 18, word);
    await checkPerson(page, "Jesus Christ");
    expect(errors).toEqual([]);
  });
}

for (const [panel, ref, verse, word, person] of [
  ["John 20", "JHN.20", 1, "Magdalene", "Mary Magdalene"],
  ["Acts 13", "ACT.13", 7, "Paulus", "Sergius Paulus"],
  ["Acts 24", "ACT.24", 27, "Festus", "Porcius Festus"],
  ["Acts 23", "ACT.23", 26, "Claudius", "Claudius Lysias"],
  ["Hebrews 4", "HEB.4", 8, "Jesus", "Joshua"],
  ["Colossians 4", "COL.4", 11, "Jesus", "Jesus"],
] as const) {
  test(`${word} in ${ref}:${verse} opens ${person}`, async ({ page }) => {
    await page.goto(`/#tab=0&tabs=h&layout=${encodeURIComponent(panel)}:${ref}`);
    await selectWord(page, panel, verse, word);
    await checkPerson(page, person);
  });
}

test("a saved Jerubbesheth link opens Gideon and navigates both ways to Abimelech", async ({ page }) => {
  const request = { kind: "genealogy", personId: "jerubbesheth_712" };
  await page.goto(`/#tab=0&tabs=h&layout=Genealogy:tool.${encodeURIComponent(encodeURIComponent(JSON.stringify(request)))}`);
  const panel = page.getByRole("region", { name: "Genealogy panel", exact: true });
  await expect(panel).toContainText("Focused on Gideon.");
  await panel.getByRole("button", { name: "Abimelech", exact: true }).click();
  await expect(panel).toContainText("Focused on Abimelech.");
  await page.reload();
  await panel.getByRole("button", { name: "Gideon", exact: true }).click();
  await expect(panel).toContainText("Focused on Gideon.");
});

test("search counts each person once and preserves namesakes listed in the same verse", async ({ page }) => {
  await page.goto("/#tab=0&tabs=h&layout=Matthew%201:MAT.1");
  await selectWord(page, "Matthew 1", 1, "Jesus");
  const search = page.getByRole("textbox", { name: "Search genealogy term" });
  const tool = search.locator('xpath=ancestor::*[@data-slot="accordion-item"][1]');
  await search.fill("Mary");
  await search.press("Enter");
  const magdalene = tool.getByRole("button", { name: /^Mary Magdalene/ });
  await expect(magdalene).toHaveCount(1);
  await expect(magdalene).toContainText("14");
  await search.fill("Elnathan");
  await search.press("Enter");
  await expect(tool.getByRole("button", { name: /Elnathan.*EZR 8:16/ })).toHaveCount(3);
  await search.fill("Jerubbesheth");
  await search.press("Enter");
  await expect(tool).toContainText("Gideon");
  await expect(tool.getByRole("button", { name: "View Tree", exact: true })).toHaveCount(1);
});

test("Isaiah 20 opens Sargon with a sourced link to Sennacherib", async ({ page }) => {
  await page.goto("/#tab=0&tabs=h&layout=Isaiah%2020:ISA.20");
  await selectWord(page, "Isaiah 20", 1, "Sargon");
  const trigger = page.getByRole("button", { name: "Genealogy", exact: true });
  const tool = trigger.locator('xpath=ancestor::*[@data-slot="accordion-item"][1]');
  await tool.getByRole("button", { name: "View Tree", exact: true }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("Focused on Sargon.");
  await expect(dialog.getByRole("link", { name: "The Metropolitan Museum of Art" })).toBeVisible();
  await dialog.getByRole("button", { name: "Sennacherib", exact: true }).click();
  await expect(dialog).toContainText("Focused on Sennacherib.");
  await dialog.getByRole("button", { name: "Sargon", exact: true }).click();
  await expect(dialog).toContainText("Focused on Sargon.");
});

test("each Simon in Acts 10:32 opens his own entry", async ({ page }) => {
  await page.goto("/#tab=0&tabs=h&layout=Acts%2010:ACT.10");
  const names = page.getByLabel("Acts 10 panel", { exact: true }).locator('[data-verse-number="32"]').last()
    .getByRole("button", { name: "Details for Simon", exact: true });
  const tool = page.getByRole("button", { name: "Genealogy", exact: true })
    .locator('xpath=ancestor::*[@data-slot="accordion-item"][1]');
  await names.first().click();
  await expect(tool).toContainText("Cephas");
  await expect(tool.getByRole("button", { name: "View Tree", exact: true })).toHaveCount(1);
  await names.last().click();
  await expect(tool).toContainText("Family not recorded.");
  await expect(tool).not.toContainText("Cephas");
  await expect(tool.getByRole("button", { name: "View Tree", exact: true })).toHaveCount(1);
});
