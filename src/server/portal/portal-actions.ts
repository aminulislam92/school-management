"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { CHILD_COOKIE, requirePortal } from "./children";

/** Show another of the user's own children (anyone else's id is ignored). */
export async function switchChildAction(studentId: number) {
  const p = await requirePortal();
  if (p.children.some((c) => c.studentId === studentId)) {
    (await cookies()).set(CHILD_COOKIE, String(studentId), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/portal", maxAge: 365 * 24 * 3600 });
  }
  redirect("/portal");
}
