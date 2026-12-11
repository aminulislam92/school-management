// /admin/time-attendance — the staff's day (T23.5); the live board comes with T23.7.
import { redirect } from "next/navigation";

export default function TimeAttendancePage() {
  redirect("/admin/time-attendance/staff");
}
