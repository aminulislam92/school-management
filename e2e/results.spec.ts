// T7.2 — a result from marks to the portal, in a real browser: the teacher enters marks for
// their section, the admin processes the exam's result and publishes it, and the student logs in
// to the portal, opens the result and downloads the marksheet PDF.
import { expect, test } from "@playwright/test";
import { expectPdf, login, setField, state } from "./helpers";

test("exam → marks → publish → marksheet in the portal", async ({ page }) => {
  const s = state();

  await test.step("the teacher enters the student's marks", async () => {
    await login(page, s.teacher, s.password);
    await page.goto(`/admin/exams/${s.examId}/marks?section=${s.sectionId}&subject=${s.examSubjectId}`);
    await expect(page.locator("#mark-sheet")).toBeVisible();
    await setField(page, `${s.student.enrollmentId}:written`, "78");
    await page.locator("#marks-submit").click();
    await expect(page.locator("#marks-saved")).toBeVisible({ timeout: 30_000 });
  });

  await test.step("the admin processes the exam's result", async () => {
    await login(page, s.admin, s.password);
    await page.goto(`/admin/results/process?session=${s.sessionId}&class=${s.classId}&what=${s.examId}`);
    // a student admitted by the other journey has no marks yet: process anyway
    const anyway = page.locator('#process-form input[name="anyway"]');
    if ((await anyway.count()) > 0) await anyway.check();
    await page.locator("#process-submit").click();
    await expect(page.locator("#process-done")).toBeVisible({ timeout: 60_000 });
  });

  await test.step("and publishes it now", async () => {
    await page.goto(`/admin/results?session=${s.sessionId}`);
    await page.locator('a[href^="/admin/results/"]').filter({ hasText: "ই-টু-ই পরীক্ষা" }).first().click();
    await expect(page.locator("#publish-form")).toBeVisible();
    await page.locator("#publish-sure").check();
    await page.locator("#publish-submit").click();
    await expect(page.locator("#unpublish-box")).toBeVisible({ timeout: 30_000 });
  });

  await test.step("the student sees it in the portal and downloads the marksheet", async () => {
    await login(page, s.student.code, s.password);
    await expect(page).toHaveURL(/\/portal/);
    await page.goto("/portal/results");
    await page.locator("[data-result]").first().click();
    await expect(page.locator("#marksheet-pdf")).toBeVisible();
    await expectPdf(page, await page.locator("#marksheet-pdf").getAttribute("href"));
  });
});
