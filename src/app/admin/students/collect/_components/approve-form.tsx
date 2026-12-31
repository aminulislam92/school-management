"use client";

// T28: the entries of one class and status. Waiting ones: tick, change a section or roll in place,
// approve up to 50 at once; each row says what to look at (the same roll twice, a roll already taken,
// an odd age). After approving, each child's result by name.
import { useActionState, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { CheckCircle2, Smartphone, UserRound, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ApproveState, RejectState } from "@/server/students/entry-office-actions";
import { REJECT_MAX } from "@/server/students/entry-guard";
import { APPROVE_MAX } from "@/server/students/entry-schema";

type Row = {
  id: number; entryNo: number; name: string; other: string; father: string; phone: string; sectionId: number; roll: number; born: string; photo: string | null; note: string | null;
  flags: string[]; student: { id: number; code: string } | null; device: string | null;
};

export function ApproveForm({ formId, status, rows, sections, action, reject }: {
  formId: number; status: string; rows: Row[]; sections: { id: number; label: string }[];
  action: (prev: ApproveState, f: FormData) => Promise<ApproveState>;
  /** T28.9: the ticked ones turned away together. */
  reject: (prev: RejectState, f: FormData) => Promise<RejectState>;
}) {
  const t = useTranslations("entryOffice");
  const te = useTranslations("studentEntry.errors");
  const ta = useTranslations("apply.errors");
  const [state, formAction, pending] = useActionState(action, {});
  const [rejected, rejectAction, rejecting] = useActionState(reject, {});
  const [ticked, setTicked] = useState<Set<number>>(new Set());
  const waiting = status === "PENDING";
  const picked = rows.filter((r) => ticked.has(r.id));
  const clean = rows.filter((r) => !r.flags.some((f) => f !== "ageForClass" && f !== "birthRegYear")).slice(0, APPROVE_MAX);
  const all = clean.length > 0 && clean.every((r) => ticked.has(r.id));
  const toggle = (id: number) => setTicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const why = (code: string) => {
    const [k, n] = code.split(":");
    return te.has(k) ? te(k, { n: n ?? "" }) : ta.has(k) ? ta(k) : te("form");
  };
  const made = state.outcomes?.filter((o) => o.ok).length ?? 0;
  const failed = state.outcomes?.filter((o) => !o.ok) ?? [];
  const small = "h-8 rounded-md border border-input bg-transparent px-2 text-sm";

  return (
    <form action={formAction} className="space-y-4" id="approve-form">
      {state.error && <p role="alert" className="text-sm text-destructive">{t(`errors.${state.error}`, { max: APPROVE_MAX })}</p>}
      {rejected.error && <p role="alert" className="text-sm text-destructive">{t(`errors.${rejected.error}`, { max: REJECT_MAX })}</p>}
      {rejected.rejected !== undefined && <p role="status" id="reject-result" className="flex items-center gap-2 rounded-md border p-4 text-sm"><XCircle className="size-4" />{t("rejectedN", { n: rejected.rejected })}</p>}
      {state.outcomes && (
        <div role="status" className="space-y-1 rounded-md border p-4 text-sm" id="approve-result">
          {made > 0 && <p className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="size-4" />{t("approved", { n: made })}</p>}
          {failed.map((o) => <p key={o.id} className="text-destructive">{o.nameBn} ({o.entryNo}): {!o.ok && why(o.error)}</p>)}
        </div>
      )}
      {rows.length === 0 ? <p className="rounded-md border p-6 text-center text-sm text-muted-foreground" id="entries-empty">{t(`empty.${status}`)}</p> : (
        <>
          {waiting && (
            <div className="sticky top-14 z-10 flex flex-wrap items-center gap-3 rounded-md border bg-background p-3">
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={all} disabled={!clean.length} onChange={() => setTicked(all ? new Set() : new Set(clean.map((r) => r.id)))} className="size-4 accent-primary" id="tick-all" />{t("tickClean", { n: clean.length })}</label>
              <Button type="submit" disabled={pending || !picked.length || picked.length > APPROVE_MAX} id="approve">{pending ? t("approving") : t("approve", { n: picked.length })}</Button>
              {picked.length > APPROVE_MAX && <span className="text-sm text-destructive">{t("errors.tooManyPicked", { max: APPROVE_MAX })}</span>}
              <span className="ms-auto flex flex-wrap items-center gap-2" id="reject-bar">
                <Input name="rejectNote" defaultValue={t("rejectNoteDefault")} aria-label={t("rejectNote")} className="h-8 w-56" maxLength={300} />
                <Button type="submit" variant="outline" formAction={rejectAction} disabled={rejecting || !picked.length || picked.length > REJECT_MAX} id="reject-picked"
                  onClick={(e) => { if (!confirm(t("rejectConfirm", { n: picked.length }))) e.preventDefault(); }}>
                  <XCircle className="size-4" />{t("rejectPicked", { n: picked.length })}
                </Button>
              </span>
            </div>
          )}
          <ul className="divide-y rounded-md border" key={`${state.at ?? 0}:${rejected.at ?? 0}`}>
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-start gap-3 p-3" data-entry={r.entryNo} data-flags={r.flags.join(" ")}>
                {waiting && <input type="checkbox" name="e" value={r.id} checked={ticked.has(r.id)} onChange={() => toggle(r.id)} aria-label={r.name} className="mt-1 size-4 accent-primary" />}
                {r.photo
                  // eslint-disable-next-line @next/next/no-img-element -- a signed, short-lived address
                  ? <img src={r.photo} alt="" className="h-14 w-11 shrink-0 rounded border object-cover" />
                  : <span className="grid h-14 w-11 shrink-0 place-items-center rounded border text-muted-foreground"><UserRound className="size-5" /></span>}
                <div className="min-w-0 flex-1 basis-52">
                  <p><Link href={`/admin/students/collect/${formId}/${r.id}`} className="font-semibold hover:underline">{r.name}</Link> <span className="text-sm text-muted-foreground">{r.other}</span></p>
                  <p className="text-sm">{t("fatherIs", { name: r.father })} · <a href={`tel:${r.phone}`} className="tabular-nums underline underline-offset-2">{r.phone}</a></p>
                  <p className="text-xs text-muted-foreground">{t("entryLine", { no: r.entryNo, born: r.born })}</p>
                  {r.flags.map((f) => <p key={f} className={`text-sm ${f === "ageForClass" || f === "birthRegYear" ? "text-amber-700 dark:text-amber-400" : "text-destructive"}`}>{t(`flags.${f}`)}</p>)}
                  {r.device && r.flags.includes("manyFromDevice") && (
                    <Link href={`/admin/students/collect/${formId}?status=${status}&device=${r.device}`} className="inline-flex items-center gap-1 text-sm text-primary underline" data-device-link>
                      <Smartphone className="size-3.5" />{t("deviceSee")}
                    </Link>
                  )}
                  {r.note && <p className="text-sm">{t("noteIs", { note: r.note })}</p>}
                </div>
                {waiting ? (
                  <div className="flex items-end gap-2">
                    <label className="text-xs text-muted-foreground"><span className="block">{t("section")}</span>
                      <select name={`section_${r.id}`} defaultValue={r.sectionId} className={small}>{sections.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select>
                    </label>
                    <label className="text-xs text-muted-foreground"><span className="block">{t("roll")}</span><Input name={`roll_${r.id}`} defaultValue={r.roll} inputMode="numeric" maxLength={4} className="h-8 w-16" /></label>
                  </div>
                ) : (
                  <p className="text-sm">{t("place", { section: sections.find((s) => s.id === r.sectionId)?.label ?? "", roll: r.roll })}{r.student && <Link href={`/admin/students/${r.student.id}`} className="block font-mono text-primary underline">{r.student.code}</Link>}</p>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </form>
  );
}
