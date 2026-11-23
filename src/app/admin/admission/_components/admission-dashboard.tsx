// The admission dashboard (T10.1), at the top of a circular's page: per class seats → applied →
// fee paid → accepted → chosen → confirmed → admitted → seats left; applications per day; the
// money; boys and girls, and where they live. Server-rendered: plain bars, no chart library.
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { dateOnly } from "@/lib/dates";
import type { AdmissionDashboard } from "@/server/admission/dashboard";

const COLS = ["applied", "feePaid", "accepted", "chosen", "confirmed", "admitted"] as const;

export async function AdmissionDashboardCard({ d }: { d: AdmissionDashboard }) {
  const t = await getTranslations("admissionDash");
  const ts = await getTranslations("onlineAdmission.subjects");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const n = (x: number) => format.number(x);
  const taka = (s: string) => format.number(Number(s), { style: "currency", currency: "BDT", maximumFractionDigits: 0 });
  const day = (ymd: string) => format.dateTime(dateOnly(ymd), { day: "numeric", month: "short", timeZone: "UTC" });
  const max = Math.max(1, ...d.daily.map((x) => x.n));
  const totalApps = d.total.row.applied;
  const genderTotal = Math.max(1, d.gender.MALE + d.gender.FEMALE + d.gender.OTHER);
  const areaMax = Math.max(1, ...d.areas.map((a) => a.n));
  const cell = "px-2 py-1.5 text-right tabular-nums";

  return (
    <Card id="admission-dashboard">
      <CardHeader><CardTitle className="text-base">{t("title")}</CardTitle></CardHeader>
      <CardContent className="space-y-6">
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-sm" id="dash-funnel">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-2 py-1.5 text-left font-medium">{t("class")}</th>
                <th className={`${cell} font-medium`}>{t("seats")}</th>
                {COLS.map((k) => <th key={k} className={`${cell} font-medium`}>{t(`cols.${k}`)}</th>)}
                <th className={`${cell} font-medium`}>{t("left")}</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {d.seats.map((s) => (
                <tr key={s.seatId} data-dash-seat={s.seatId}>
                  <td className="px-2 py-1.5">{bn ? s.class.nameBn : s.class.nameEn}</td>
                  <td className={cell}>{n(s.seats)}</td>
                  {COLS.map((k) => <td key={k} className={cell} data-col={k}>{n(s.row[k])}</td>)}
                  <td className={`${cell} font-medium ${s.left === 0 ? "text-emerald-700 dark:text-emerald-400" : ""}`} data-col="left">{n(s.left)}</td>
                </tr>
              ))}
            </tbody>
            {d.seats.length > 1 && (
              <tfoot className="border-t bg-muted/30 font-medium">
                <tr>
                  <td className="px-2 py-1.5">{t("total")}</td>
                  <td className={cell}>{n(d.total.seats)}</td>
                  {COLS.map((k) => <td key={k} className={cell}>{n(d.total.row[k])}</td>)}
                  <td className={cell}>{n(d.total.left)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        <p className="-mt-4 text-xs text-muted-foreground">{t("funnelHint")}</p>

        <div className="grid gap-3 sm:grid-cols-4" id="dash-money">
          {([["online", d.money.online], ["cash", d.money.cash], ["due", d.money.due], ["admission", d.money.admissionOnline]] as const).map(([k, v]) => (
            <div key={k} className="rounded-lg border p-3" data-money={k}>
              <div className="text-xs text-muted-foreground">{t(`money.${k}`)}</div>
              <div className={`text-lg font-semibold tabular-nums ${k === "due" && Number(v) > 0 ? "text-destructive" : ""}`}>{taka(v)}</div>
              {k === "due" && d.money.dueCount > 0 && <div className="text-xs text-muted-foreground">{t("money.dueCount", { n: d.money.dueCount })}</div>}
              {k === "admission" && <div className="text-xs text-muted-foreground">{t("money.admissionCount", { n: d.money.admissionCount })}</div>}
            </div>
          ))}
        </div>

        {d.daily.length > 0 && (
          <div>
            <p className="mb-2 text-sm font-medium">{t("dailyTitle", { n: totalApps })}</p>
            <div className="flex h-32 items-end gap-px rounded-md border p-2" id="dash-daily" role="img" aria-label={t("dailyAria", { from: day(d.daily[0].day), to: day(d.daily.at(-1)!.day), max })}>
              {d.daily.map((x) => (
                <div key={x.day} className="flex h-full min-w-0 flex-1 items-end" title={`${day(x.day)}: ${n(x.n)}`} data-day={x.day} data-n={x.n}>
                  <div className="w-full rounded-t-sm bg-primary/80" style={{ height: `${(x.n / max) * 100}%`, minHeight: x.n ? 2 : 0 }} />
                </div>
              ))}
            </div>
            <div className="mt-1 flex justify-between text-xs text-muted-foreground">
              <span>{day(d.daily[0].day)}</span>
              <span>{t("dailyMax", { n: max })}</span>
              <span>{day(d.daily.at(-1)!.day)}</span>
            </div>
          </div>
        )}

        <div className="grid gap-6 sm:grid-cols-2">
          <div id="dash-gender">
            <p className="mb-2 text-sm font-medium">{t("genderTitle")}</p>
            <ul className="space-y-1.5 text-sm">
              {(["MALE", "FEMALE", "OTHER"] as const).filter((g) => g !== "OTHER" || d.gender.OTHER > 0).map((g) => (
                <li key={g} data-gender={g}>
                  <div className="flex justify-between"><span>{t(`gender.${g}`)}</span><span className="tabular-nums">{n(d.gender[g])} ({format.number(d.gender[g] / genderTotal, { style: "percent" })})</span></div>
                  <div className="mt-0.5 h-1.5 rounded-full bg-muted"><div className="h-1.5 rounded-full bg-primary/70" style={{ width: `${(d.gender[g] / genderTotal) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          </div>
          <div id="dash-areas">
            <p className="mb-2 text-sm font-medium">{t("areaTitle")}</p>
            {d.areas.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("noArea")}</p>
            ) : (
              <ul className="space-y-1.5 text-sm">
                {d.areas.map((a) => (
                  <li key={a.upazila} data-upazila={a.upazila}>
                    <div className="flex justify-between gap-2"><span className="truncate">{bn ? a.bn : a.en}</span><span className="tabular-nums">{n(a.n)}</span></div>
                    <div className="mt-0.5 h-1.5 rounded-full bg-muted"><div className="h-1.5 rounded-full bg-primary/70" style={{ width: `${(a.n / areaMax) * 100}%` }} /></div>
                  </li>
                ))}
                {d.others > 0 && <li className="flex justify-between text-muted-foreground"><span>{t("otherAreas")}</span><span className="tabular-nums">{n(d.others)}</span></li>}
                {d.unknown > 0 && <li className="flex justify-between text-muted-foreground"><span>{t("unknownArea")}</span><span className="tabular-nums">{n(d.unknown)}</span></li>}
              </ul>
            )}
          </div>
        </div>

        {d.subjects.length > 0 && (
          // T10.10: how many chose each subject (main / 4th), per class — for teachers and sections
          <div id="dash-subjects">
            <p className="mb-2 text-sm font-medium">{ts("dashTitle")}</p>
            <div className="grid gap-4 sm:grid-cols-2">
              {d.subjects.map((x) => (
                <div key={x.seatId} data-subjects={x.seatId}>
                  <p className="mb-1 text-xs text-muted-foreground">{x.class ? (bn ? x.class.nameBn : x.class.nameEn) : ""}</p>
                  <ul className="space-y-1 text-sm">
                    {x.subjects.map((s) => (
                      <li key={s.id} className="flex justify-between gap-2" data-subject={s.code}>
                        <span className="truncate"><span className="font-mono text-xs text-muted-foreground">{s.code}</span> {bn ? s.nameBn : s.nameEn}</span>
                        <span className="shrink-0 tabular-nums">{ts("main")} {n(s.main)} · {ts("fourth")} {n(s.fourth)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
