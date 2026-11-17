// Shared steps for the browser tests.
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, type Page } from "@playwright/test";

export type E2eState = {
  baseURL: string; password: string; admin: string; teacher: string;
  sessionId: number; classId: number; sectionId: number; examId: number; examSubjectId: number;
  student: { code: string; enrollmentId: number };
};

/** What e2e/setup.ts made (logins and ids). */
export const state = (): E2eState => JSON.parse(readFileSync(path.join(process.cwd(), "e2e", ".state.json"), "utf8"));

/** Log in on the school's site and wait until the login page is left. */
export async function login(page: Page, identifier: string, password: string) {
  await page.context().clearCookies();
  await page.goto("/login");
  await page.locator("#identifier").fill(identifier);
  await page.locator("#password").fill(password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60_000 });
  await expect(page.locator("#login-error")).toHaveCount(0);
}

/** Fill a form field by its name, whatever it is: a text box, a select, radios or a checkbox. */
export async function setField(page: Page, name: string, value: string) {
  const boxes = page.locator(`[name="${name}"]`);
  await expect(boxes.first()).toBeAttached();
  const kind = await boxes.first().evaluate((e) => `${e.tagName.toLowerCase()}:${(e as HTMLInputElement).type ?? ""}`);
  if (kind.startsWith("select")) await boxes.first().selectOption(value);
  else if (kind.endsWith(":radio")) await page.locator(`[name="${name}"][value="${value}"]`).check({ force: true });
  else if (kind.endsWith(":checkbox")) await boxes.first().setChecked(value === "on", { force: true });
  else await boxes.first().fill(value);
}

/** A file link (a PDF) opened with the page's own login: it must answer 200 with a PDF.
 *  Fetched inside the browser, not with page.request: Chrome sends *.localhost to this
 *  computer by itself, but Node on Windows can't look the name up (ENOTFOUND). */
export async function expectPdf(page: Page, href: string | null) {
  expect(href).toBeTruthy();
  const res = await page.evaluate(async (url) => {
    const r = await fetch(url, { credentials: "same-origin" });
    return { status: r.status, type: r.headers.get("content-type") ?? "" };
  }, href!);
  expect(res.status).toBe(200);
  expect(res.type).toContain("application/pdf");
}
