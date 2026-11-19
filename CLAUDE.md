# School Management System (Bangladesh)

Multi-school SaaS for Bangladeshi schools and colleges (Play–Class 12).
The developer is learning Next.js: after each change, explain briefly in Bangla what changed and why.

@AGENTS.md

## Stack
- Next.js 16 (App Router, Turbopack, Cache Components on), React 19, TypeScript strict
- MySQL 8 (utf8mb4) + Prisma 6 — do not upgrade Prisma to 7+ without a plan (datasource URL moves to prisma.config.ts)
- Tailwind CSS 4 + shadcn/ui (base-nova style, `cn` from the `cn` package)
- next-intl (Bangla default, English; locale in a cookie, not the URL)
- Auth: own signed-cookie session with `jose` (Next.js docs pattern), not Auth.js. zod for validation, bcryptjs for passwords
- Vitest for unit tests

## Commands
- Mobile scanner on a phone needs https: run an HTTPS tunnel to `npm run dev` (e.g. `cloudflared tunnel --url http://localhost:3000`) and put its address in `SCANNER_BASE_URL` in `.env`
- Dev: `npm run dev` (school apps on `http://demo.localhost:3000`)
- Forgot-password codes and guardian login codes go by SMS (T5.11). With the dev-log provider the SMS is printed in the `npm run dev` terminal (`[DEV] SMS to ...`); a user without a phone gets `[DEV] Password reset code ...` in development only, never in production
- Lint / types / tests: `npm run lint`, `npm run typecheck`, `npm test` (no DB), `npm run test:db` (uses local MySQL)
- CI (T7.4, `.github/workflows/ci.yml`): every push and PR runs lint, `next typegen` + typecheck, `npm test` (PDF tests with Chrome) and, against a fresh MySQL 8 with all migrations, `npm run test:db`. A new env var a test needs goes in the workflow's `env` too (throwaway test values only, real secrets never)
- Server (T7.8): `docker compose up -d --build` with `.env` from `.env.production.example`; steps in `docs/deploy.md`. Images: `app` (standalone + Chromium, `CHROME_NO_SANDBOX=1`), `migrate` (runs `prisma migrate deploy` on every deploy; also for one-off scripts like `scripts/create-super-admin.ts`), `cron` (`scripts/cron.mjs`, Dhaka times — add a new job there), `caddy` (`deploy/Caddyfile`, on-demand SSL; it asks `/api/tls/ask`, logic in `src/server/tls-ask.ts`). A new env var goes in `.env.production.example` too
- Maintenance mode (T7.10): `src/proxy.ts` answers every school-site request with the maintenance page (503) while the super admin's switch (`/super/settings`, `PlatformSetting.maintenanceOn`, fetched from `/api/maintenance/state` every 10 s by `src/lib/maintenance-state.ts`) or `MAINTENANCE_MODE=1` in `.env` is on; `/api/cron/*` waits on every host. What stays open is the `OPEN` list in `src/lib/maintenance.ts`: a new payment-gateway callback or webhook that must keep working goes there. While the app is stopped Caddy shows `deploy/maintenance.html`
- File storage (T7.9): `STORAGE_DRIVER=local` (files in `STORAGE_DIR`) or `s3` (any S3-compatible service; `S3_*` in `.env`, bucket private). `npm run storage:check` tries the S3 settings; `npm run storage:copy` (`-- --dry-run` first) copies the local files to the bucket, skipping ones already there. Code only uses `getFileStore()` from `src/server/storage`; the S3 driver signs requests itself (`sigv4.ts`, tested with AWS's examples), no AWS SDK
- Browser tests (T7.1, T7.2): `npm run e2e` (Playwright, Chromium; once: `npx playwright install chromium`). Start the app first (`npm run dev`, or Playwright starts it). On Windows, if `npm run dev` throws `EPERM ... rename` in `.next` (a page answers 500), run them on the built app instead: `npm run build`, `npm run start`, then `npm run e2e`. Its global setup (`e2e/setup.ts`, also `npm run e2e:setup`) makes a fresh school `e2e` (http://e2e.localhost:3000; an older one is closed and renamed, the demo school is never touched); logins and ids go to `e2e/.state.json`. Files (PDFs) are fetched inside the browser (`expectPdf`), because Node on Windows can't resolve `*.localhost`. Selectors use the pages' `id`s and field `name`s: keep those stable, or update `e2e/*.spec.ts`. CI runs them on the built app; on a failure the run's `playwright-report` artifact has screenshots and a trace
- DB: `npm run db:migrate -- --name <name>`, `npm run db:seed`, `npm run db:studio`
- Build: `npm run build`
- Scheduled jobs on your own computer: `npm run cron:dev` next to `npm run dev` (calls /api/cron/sms-queue every minute and gateway-health every 5; needs CRON_SECRET in .env). The SMS gateway's webhook can't reach localhost: the queue job also asks the gateway service itself (`src/server/sms/gateway-poll.ts`).

## Docs (read before a task)
- Requirements: `docs/01-PRD.md`
- Pages, actions, API, permissions: `docs/03-routes.md`
- Task list (tick when done): `docs/04-tasks.md`
- Schema (source of truth): `prisma/schema.prisma`; default master data: `src/server/school-defaults.ts`

## Rules
- Multi-tenant: inside a school, always query through `const { school, sdb } = await getSchoolDb()` (`src/lib/tenant.ts`), never the plain `db`. `sdb` adds the school filter to every query and refuses cross-school writes (`src/server/db/school-db.ts`). Plain `db` is only for super-admin pages, seed and system jobs.
- New Prisma model: give it `schoolId`, or add it to `CHILD_MODELS`/`GLOBAL_MODELS` in `src/server/db/tenant-scope.ts` — `npm test` fails until you do.
- `sdb` does not check ids inside nested writes (`connect`, nested `create`): when an action receives foreign ids (sectionId, subjectId ...), load them through `sdb` first. No raw SQL with school data.
- Run `npm run test:db` (needs local MySQL) after touching `school-db.ts` or `tenant-scope.ts`.
- Auth: every protected page/action starts with `await requireUser([roles])` from `src/server/auth/dal.ts` (proxy.ts only checks that a cookie exists). The session cookie is bound to one host; `getSession()` also checks it belongs to the current school and that the school is ACTIVE (a SUSPENDED/CLOSED school logs everyone out).
- Permissions: one table in `src/server/auth/permissions.ts`. Pages use `await requirePermission("fee.collect")`, server actions use `await assertPermission("fee.collect")` (throws). Menus use `permissionsFor(user.roles)`. Row-level limits (a teacher's own sections, a guardian's own children) are extra checks next to the data. Changing the table means updating `permissions.test.ts` and docs/03-routes.md §8.
- Students who left (TC, `status: LEFT`) can't log in: the login check refuses a STUDENT whose student row isn't ACTIVE, and a TC bumps their `sessionVersion`. When the guardian portal/OTP is built, a guardian may log in only while at least one of their children is ACTIVE.
- Two different "suspended": `School.status` is the super admin's switch (SUSPENDED/CLOSED = nobody of the school can log in). `Subscription.status` is moved by the daily job (`/api/cron/subscriptions`, rules in `src/server/services/subscription-state.ts`): ended → GRACE 7 days → SUSPENDED = view-only (log in and look, nothing new saved, data never deleted). Read it with `schoolSubscription(schoolId)` (`src/server/school/subscription-access.ts`). The write guard is inside `assertPermission`: in a view-only school it saves nothing and redirects to `/admin/view-only`; write API routes check `isReadOnly(user)` and answer 423. So every new server action must call `assertPermission` (directly or through a helper in its file) — `src/server/auth/write-guard.test.ts` fails otherwise; the few actions that stay open in view-only (login, own password, language, portal child switch) are listed there.
- Plan modules (T6.6): `Plan.features` decides which modules a school may use (`src/server/services/plan-features.ts` maps permissions to modules; the rest is core). `requirePermission` / `assertPermission` check it and send the user to `/admin/upgrade`; a module without its own permission uses `requireFeature("routine")`; route handlers use `featureRefusal(user, ...)`; jobs and automatic SMS check `schoolFeaturesAt(schoolId, now)`. A new feature page or job must do the same.
- Check role/permission on the server in every action, not only in the UI.
- Security walls (T7.3): `src/server/security/isolation.db.test.ts` tries, from the outside, what each role must not do (another school's ids, another section, another family's child, fees a student may not see). A new feature that shows or changes per-school, per-section or per-family data adds its "must be refused" case there. Whether a login cookie belongs to the visited site is `sessionFitsSite` (`src/server/auth/session-site.ts`).
- Public actions on a school's site (no login, e.g. `src/server/admission/apply-actions.ts`) must not `redirect()`: Next renders the target through an internal request to the plain host, which the proxy treats as the main site, so the page comes back "not found". Return the result (a token) and navigate with `router.push` in the form. They are listed as open in `write-guard.test.ts` and do their own checks (school takes it, limits).
- Never trust `schoolId` from the client; take it from the session and the subdomain.
- Online payments (T6.10, `src/server/admission/payments.ts`; SSLCommerz and bKash Tokenized Checkout — no Send Money/TrxID): what a gateway sends back is never trusted; a payment becomes VERIFIED only after the gateway's own API (SSLCommerz Order Validation; bKash execute or payment status) confirms our transaction id and the exact amount. Gateway credentials are stored sealed (`seal()` from `src/server/crypto/secret-box.ts`), never shown again, never written to the audit log.
- Money is `Decimal` (`@db.Decimal(10,2)`), never Float. Use string/Decimal math, not JS floats.
- Per-year student data (class, section, roll, group, 4th subject) lives in `Enrollment`, not `Student`.
- A subject's code is unique within its `stage` (`Subject.stage`: ALL, PRE_PRIMARY, PRIMARY, SECONDARY, HIGHER_SECONDARY), as on the boards' lists (SSC 109 Mathematics, HSC 109+110 Economics); an ALL subject's code is taken in every stage. Never find a subject by code alone: inside a class use `pickByCode(subjects, code, class.level)` from `src/server/academic/subject-schema.ts`, and a class takes only subjects that `fitsLevel(stage, class.level)`.
- Never hard-delete students, invoices, payments or schools: use status / VOID.
- Log changes to marks, fees, discounts, late-fee waivers and receipts in `AuditLog`. New code writes it with `audit(tx, { ..., before, after })` from `src/server/audit.ts` inside the same transaction: it keeps only the changed fields and skips the write when nothing changed. Log readable values (section name, subject code), not just ids.
- Cache Components: code that reads cookies/headers/session must render inside `<Suspense>` (root layout already wraps pages once). Don't add `'use cache'` to per-user data, or to per-school data unless the school is a function argument (the cache key) and the data is public; then tag it and `updateTag` it on save (example: `schoolDefaultLocale` in `src/lib/tenant.ts`). Never query the database in the root layout or `src/i18n/request.ts` without such a cache.
- Request-time data inside a page (database queries, `connection()`, `new Date()`, `Math.random()`) goes in its own async component wrapped in the page's own `<Suspense fallback={...}>`; call `await connection()` before using the current time. Check `npm run dev` output for "uncached data" / "unstable value" errors — `npm run build` does not catch them all.
- Files: only the school logo, the home page's banner and head's photo (`site-…` keys), and the PDF of a notice marked for the website are public (`fileUrl(key)`). Every other file (signature, photos, attachments) is shown with `signedFileUrl(key)` from `src/server/storage/signed-url.ts`, only after the page checked the user may see it; call `await connection()` first (it uses the current time). Uploads go through `POST /api/files/upload` (add a kind + permission there).
- UI text goes in `messages/bn.json` and `messages/en.json`; no hardcoded strings in components.
- Numbers inside messages use ICU number format (`{count, number}`), so Bangla shows ৮ instead of 8. Dates/times use `format.dateTime(...)` from next-intl.
- Password changes bump `User.sessionVersion` (logs out other devices). Anything else that must force a logout (role change, deactivation) should bump it too.
- Bangla text must work everywhere: forms, PDFs (Bangla font), Excel, SMS.
- Business rules (GPA, fees, late fee, promotion) live in `src/server/services/` as pure functions with unit tests.
- Client components (`"use client"`) must never import a file that imports `@/lib/db` (Next.js refuses: `server-only`). Put constants and zod schemas a form needs in a separate db-free file (pattern: `src/server/super/plan-schema.ts` + `plans.ts`).
- Forms: `useActionState` + server action. On a failed save return the submitted `values` and use them as `defaultValue`, because React resets the form after an action. Return a fresh `at: Date.now()` with every result and put `key={state.at}` on the fields. Never make a `<select>` or radio controlled (`value=`/`checked=`) inside such a form: the reset jumps it back to the first option. Use `defaultValue`/`defaultChecked` + `onChange` to track it.
- Small changes: one task from `docs/04-tasks.md` per branch and commit.
- Never commit `.env`. Add new env vars to `.env.example`.
