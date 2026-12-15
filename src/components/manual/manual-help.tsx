"use client";

// The "?" in the top bar (the school panel, and the guardian's and student's portal): opens the
// manual's chapter that explains the page you are on (markdown.ts chapterForPath), or the manual
// itself where no chapter does. `base`: where that frame's manual lives.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { CircleHelp } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { chapterForPath } from "@/server/manual/markdown";

export type HelpItem = { page: string; book: string; slug: string; title: string; tour: { target: string; text: string }[] };

export function ManualHelp({ items, base = "/admin/manual" }: { items: HelpItem[]; base?: string }) {
  const t = useTranslations("manual");
  const pathname = usePathname();
  const c = chapterForPath(items, pathname);
  const href = c ? `${base}/${c.book}/${c.slug}` : base;
  const label = c ? t("helpFor", { title: c.title }) : t("title");
  return (
    <Link href={href} id="manual-help" aria-label={label} title={label} className={buttonVariants({ variant: "ghost", size: "icon" })}>
      <CircleHelp className="size-5" aria-hidden />
    </Link>
  );
}
