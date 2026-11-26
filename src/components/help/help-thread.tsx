// One help request with its answers and the check code (T6.16), for the school's and the super
// admin's pages. The caller found the request (only its own school's, or the super admin's).
import { getFormatter, getTranslations } from "next-intl/server";
import { FileDown } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { helpCheckCode, type HelpRecord } from "@/server/help/help-proof";

export async function HelpThread({ record, pdfHref }: { record: HelpRecord; pdfHref: string }) {
  const t = await getTranslations("help");
  const format = await getFormatter();
  const when = (d: Date) => format.dateTime(d, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-sm">{record.number}</span>
        <Badge variant={record.status === "OPEN" || record.status === "IN_PROGRESS" ? "default" : "outline"}>{t(`statuses.${record.status}`)}</Badge>
        <Badge variant="outline">{t(`categories.${record.category}`)}</Badge>
        <a href={pdfHref} target="_blank" rel="noreferrer" className={cn(buttonVariants({ size: "sm", variant: "outline" }), "ml-auto")} id="help-pdf">
          <FileDown className="size-4" />
          {t("pdfLink")}
        </a>
      </div>
      <div className="rounded-md border p-4">
        <p className="text-xs text-muted-foreground">{t("asked", { name: record.requestedBy, at: when(record.createdAt) })}{record.contactPhone ? ` · ${record.contactPhone}` : ""}</p>
        <p className="mt-2 whitespace-pre-wrap text-sm">{record.body}</p>
      </div>
      {record.replies.map((x, i) => (
        <div key={i} className={cn("rounded-md border p-4", x.fromPlatform && "border-sky-300 bg-sky-50 dark:bg-sky-950")} data-from-platform={x.fromPlatform}>
          <p className="text-xs text-muted-foreground">{x.fromPlatform ? t("pdf.platform") : t("pdf.schoolSide")} · {x.author} · {when(x.at)}</p>
          <p className="mt-2 whitespace-pre-wrap text-sm">{x.body}</p>
        </div>
      ))}
      <p className="text-xs text-muted-foreground" id="help-check-code">{t("pdf.checkCode")}: <span className="font-mono">{helpCheckCode(record)}</span> — {t("codeHint")}</p>
    </div>
  );
}
