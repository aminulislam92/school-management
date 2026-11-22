// The bell for whoever is logged in (T14.2), for the panel's header. Render inside <Suspense>:
// it reads the session. Nobody logged in, or still to change the password: nothing.
import { getCurrentSchool } from "@/lib/tenant";
import { getCurrentUser } from "@/server/auth/dal";
import { forSchool } from "@/server/db/school-db";
import { bellView } from "@/server/notifications/render";
import { BellMenu } from "./bell-menu";

export async function NotificationBell({ listHref }: { listHref: string }) {
  const [school, user] = await Promise.all([getCurrentSchool(), getCurrentUser()]);
  if (!school || !user || user.mustChangePassword || user.schoolId !== school.id) return null;
  return <BellMenu initial={await bellView(forSchool(school.id), school.id, user)} listHref={listHref} />;
}
