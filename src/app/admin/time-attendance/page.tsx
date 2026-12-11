// /admin/time-attendance — for now the settings (T23.1); the day's board comes with T23.6.
import { redirect } from "next/navigation";

export default function TimeAttendancePage() {
  redirect("/admin/time-attendance/settings");
}
