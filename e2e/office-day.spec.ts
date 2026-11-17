// T7.1 — an office day, in a real browser: the admin logs in, admits a new student (the
// step-by-step form), takes attendance (the new student absent), takes a month's fee in advance
// at the fee desk, and gets a receipt whose PDF opens.
import { expect, test } from "@playwright/test";
import { expectPdf, login, setField, state } from "./helpers";

test("login → admission → attendance → fee → receipt", async ({ page }) => {
  const s = state();
  const today = new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10); // Dhaka

  await test.step("the admin logs in", async () => {
    await login(page, s.admin, s.password);
    await expect(page).toHaveURL(/\/admin/);
  });

  let code = "";
  await test.step("admits a new student", async () => {
    await page.goto("/admin/students/new");
    // 1 enrollment: class, then its section (the section list follows the class), then the roll
    await page.locator("#classId").selectOption(String(s.classId));
    await setField(page, "enrollment.sectionId", String(s.sectionId));
    await setField(page, "enrollment.roll", "2");
    await page.locator("#step-next").click();
    // 2 the student
    await setField(page, "student.nameBn", "রফিকুল ইসলাম");
    await setField(page, "student.nameEn", "Rafiqul Islam");
    await setField(page, "student.dateOfBirth", "2014-05-10");
    await setField(page, "student.birthRegNo", "20142691234567890");
    await setField(page, "student.gender", "MALE");
    await setField(page, "student.religion", "ISLAM");
    const admitted = page.locator('[name="student.admissionDate"]');
    if ((await admitted.count()) > 0 && !(await admitted.inputValue())) await admitted.fill(today);
    await page.locator("#step-next").click();
    // 3 parents: the father is the guardian (the form's default), with his mobile
    await setField(page, "student.fatherName", "আব্দুল করিম");
    await setField(page, "student.motherName", "রাশেদা বেগম");
    await setField(page, "student.fatherPhone", "01712000001");
    await page.locator("#step-next").click();
    // 4 address (optional) → 5 preview
    await page.locator("#step-next").click();
    await expect(page.locator("#admission-preview")).toBeVisible();
    await page.locator("#admit").click();
    await expect(page.locator("#admitted")).toBeVisible({ timeout: 60_000 });
    code = (await page.locator("#student-code").innerText()).trim();
    expect(code).not.toBe("");
  });

  await test.step("takes attendance: the new student (roll 2) absent", async () => {
    await page.goto(`/admin/attendance?section=${s.sectionId}`);
    await expect(page.locator("#sheet")).toBeVisible();
    await page.locator('[data-roll="2"] input[value="ABSENT"]').check({ force: true });
    await page.locator('#sheet button[type="submit"]').click();
    await expect(page.locator('#sheet [role="status"]')).toBeVisible({ timeout: 30_000 });
  });

  await test.step("takes next month's fee in advance and prints the receipt", async () => {
    await page.goto(`/admin/fees/collect?q=${encodeURIComponent(code)}`);
    await expect(page.locator("#collect-panel")).toBeVisible();
    // a student with nothing owed sees the months to come at once; otherwise they are one click away
    const more = page.locator("#show-advance");
    if (await more.isVisible()) await more.click();
    await page.locator('input[name="advance"]').first().check();
    await expect(page.locator("#c-amount")).not.toHaveValue("");
    await page.locator("#collect-submit").click();
    await expect(page.locator("#receipt-no")).toBeVisible({ timeout: 30_000 });
    await expectPdf(page, await page.locator("#receipt-pdf").getAttribute("href"));
  });
});
