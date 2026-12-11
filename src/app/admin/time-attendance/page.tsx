// /admin/time-attendance — for now the machines (T23.2); the day's board comes with T23.7.
import { redirect } from "next/navigation";

export default function TimeAttendancePage() {
  redirect("/admin/time-attendance/devices");
}
