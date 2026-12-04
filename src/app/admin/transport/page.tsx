// /admin/transport — the menu's entry: the routes (T17.1).
import { redirect } from "next/navigation";

export default function TransportPage() {
  redirect("/admin/transport/routes");
}
