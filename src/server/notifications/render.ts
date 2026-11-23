// The bell's rows in words (T14.2): each kind's message (notifications.kinds.<kind>) with its
// params, in the reader's language now. A row whose params no longer fit its message shows the
// plain "a notification" line instead of failing the page.
import "server-only";
import type { Role } from "@prisma/client";
import { getTranslations } from "next-intl/server";
import type { SchoolDb } from "@/server/db/school-db";
import { toDhakaYmd } from "@/lib/dates";
import { bell } from "./notify";
import { pendingWork } from "./pending-work";

export type BellRow = { id: number; text: string; link: string | null; at: string; read: boolean };
/** T14.5: what waits for the person, in words */
export type BellWork = { key: string; text: string; link: string };
export type BellView = { unread: number; rows: BellRow[]; work: BellWork[] };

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

/** The bell for one person: the unread count, the newest rows and what waits for them (T14.5), in words. */
export async function bellView(sdb: SchoolDb, schoolId: number, user: { id: number; roles: readonly Role[] }, now = new Date()): Promise<BellView> {
  const [b, work, t] = await Promise.all([bell(sdb, user.id, now), pendingWork(sdb, schoolId, user, toDhakaYmd(now)), getTranslations("notifications.work")]);
  return {
    unread: b.unread,
    rows: await renderRows(b.rows),
    work: work.map((w) => ({ key: `${w.key}:${w.name ?? ""}`, text: t(w.key, { n: w.n, amount: w.amount ?? 0, name: w.name ?? "" }), link: w.link })),
  };
}
