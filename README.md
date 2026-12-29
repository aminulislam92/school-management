# ShikkhaDesk

[![CI](https://github.com/aminulislam92/school-management/actions/workflows/ci.yml/badge.svg)](https://github.com/aminulislam92/school-management/actions/workflows/ci.yml)

School management software for Bangladeshi schools and colleges, from Play to Class 12. One installation serves many schools. Each school gets its own website, admin panel and portal for students and guardians, in Bangla and English.

**[Open the live demo](https://test.edu.diverceit.com)**. The [login page](https://test.edu.diverceit.com/login) lists demo accounts for an admin, teacher, accountant, guardian and student. The data is made up, no SMS or payment leaves the demo, and it resets every night.

![Public website of the demo school, with its banner, admission notice and notice board](public/product/school-website.jpg)

![Admin dashboard with student count, fee collection, dues and latest notices](public/product/dashboard.jpg)

## What it does

| Area | Features |
| --- | --- |
| Students and staff | Profiles, Excel import, yearly enrolment, ID cards, certificates, leave |
| Attendance | Daily attendance by section, phone barcode scanner, ZKTeco device support |
| Exams | Mark entry, board-style GPA, fourth subject rules, merit positions, PDF marksheets |
| Fees and accounts | Invoices, discounts, late fees, receipts, income and expense |
| Online payment | SSLCommerz and bKash, using each school's own merchant account |
| Admission | Online applications, seats, selection and admission fees |
| Communication | Notices, SMS with prepaid credits, in-app notifications |
| Daily work | Class routine, lesson plans, homework, library, transport |
| School website | Notices, results, gallery, staff and committee pages, custom domain |
| Platform owner | Schools, plans, subscriptions, SMS credits, storage and support requests |

## How it is built

- **Next.js 16** (App Router), **React 19** and **TypeScript** in strict mode
- **MySQL 8** with **Prisma 6**
- **Tailwind CSS 4** and **shadcn/ui**
- **next-intl** for Bangla and English
- **Vitest** and **Playwright** for tests, run by **GitHub Actions**
- **Docker Compose** and **Caddy** on a VPS, with automatic HTTPS for school domains

Some design decisions:

- **Schools are kept apart in the data layer.** Code inside a school uses a database client that adds the school filter to every query and refuses writes to another school. Tests try to cross that boundary from each role.
- **Permissions are checked on the server.** Every protected page and action checks the user's role, and also whether the school's plan includes that module.
- **Payments are verified with the gateway.** A payment counts only after the gateway's own API confirms the transaction and the exact amount.
- **Money is stored as decimals, and corrections leave a trail.** Invoices and payments are voided, never deleted. Changes to marks and fees go to an audit log.

## Run it locally

You need Node.js 22 or newer, MySQL 8, and Chrome, Edge or Chromium for making PDFs.

1. Create an empty MySQL database named `school_db` with the `utf8mb4` character set.
2. Install the packages and create your settings file:

   ```bash
   git clone https://github.com/aminulislam92/school-management.git
   cd school-management
   npm install
   cp .env.example .env
   ```

3. In `.env`, set `DATABASE_URL`, `AUTH_SECRET` and `SECRET_BOX_KEY`. The file has the command that generates each secret. Choose your own `SEED_*` passwords too.
4. Create the tables, add the starting data and start the app:

   ```bash
   npm run db:migrate
   npm run db:seed
   npm run dev
   ```

The platform panel is at `http://localhost:3000/login` and the sample school is at `http://demo.localhost:3000`. In development, SMS messages are printed in the terminal instead of being sent.

## Checks

| Command | What it runs |
| --- | --- |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript |
| `npm test` | Unit tests, no database needed |
| `npm run test:db` | Database tests, including the walls between schools |
| `npm run e2e` | Browser tests with Playwright |

## Project layout

```
src/app/          pages: school website, /admin, /portal and /super
src/server/       business logic, permissions, jobs and integrations
src/components/   shared interface components
messages/         Bangla and English text
prisma/           database schema, migrations and seed
e2e/              browser tests
docs/             requirements, routes, tasks and deployment (in Bangla)
```

To run it on a server, follow [docs/deploy.md](docs/deploy.md).

## Author

Built by [Md. Aminul Islam](https://github.com/aminulislam92) at [Diverce IT](https://diverceit.com). To see it for your school, write to [info@diverceit.net](mailto:info@diverceit.net).
