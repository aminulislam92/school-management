// The bell's rows in words (T14.2): each kind's message (notifications.kinds.<kind>) with its
// params, in the reader's language now. A row whose params no longer fit its message shows the
// plain "a notification" line instead of failing the page.
import "server-only";
import { getTranslations } from "next-intl/server";
import type { SchoolDb } from "@/server/db/school-db";
import { bell } from "./notify";

export type BellRow = { id: number; text: string; link: string | null; at: string; read: boolean };
export type BellView = { unread: number; rows: BellRow[] };

type Row = { id: number; kind: string; params: unknown; link: string | null; createdAt: Date; readAt: Date | null };

export async function renderRows(rows: Row[]): Promise<BellRow[]> {
  const t = await getTranslations("notifications");
  return rows.map((r) => {
    const params = r.params && typeof r.params === "object" ? (r.params as Record<string, string | number>) : {};
    let text: string;
    try {
      text = t(`kinds.${r.kind}`, params);
    } catch {
      text = t("fallback");
    }
    return { id: r.id, text, link: r.link, at: r.createdAt.toISOString(), read: r.readAt !== null };
  });
}

/** The bell for one person: the unread count and the newest rows in words. */
export async function bellView(sdb: SchoolDb, userId: number): Promise<BellView> {
  const b = await bell(sdb, userId);
  return { unread: b.unread, rows: await renderRows(b.rows) };
}
