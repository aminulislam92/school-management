// The first super admin on a new server (T7.8). `npm run db:seed` is only for development
// (it makes a demo school); on a server run this once instead:
//   docker compose run --rm -e SUPER_ADMIN_EMAIL=you@example.com -e SUPER_ADMIN_PASSWORD='...' migrate \
//     node --import tsx scripts/create-super-admin.ts
// The password must be changed at the first login. An existing super admin is never touched.
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const email = (process.env.SUPER_ADMIN_EMAIL ?? "").trim().toLowerCase();
const password = process.env.SUPER_ADMIN_PASSWORD ?? "";

async function main() {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Set SUPER_ADMIN_EMAIL to an email address.");
  if (password.length < 12) throw new Error("Set SUPER_ADMIN_PASSWORD to at least 12 characters.");
  const db = new PrismaClient();
  try {
    const existing = await db.user.findFirst({ where: { schoolId: null, roles: { some: { role: "SUPER_ADMIN" } } }, select: { email: true } });
    if (existing) {
      console.log(`A super admin already exists (${existing.email}); nothing changed.`);
      return;
    }
    await db.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(password, 12),
        mustChangePassword: true,
        roles: { create: { role: "SUPER_ADMIN" } },
      },
    });
    console.log(`Super admin ${email} created. Log in at https://<ROOT_DOMAIN>/login and change the password.`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error(`✗ ${(e as Error).message}`);
  process.exitCode = 1;
});
