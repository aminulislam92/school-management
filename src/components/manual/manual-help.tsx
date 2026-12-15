"use client";

// The "?" in the school panel's top bar: opens the manual's chapter that explains the page you are
// on (markdown.ts chapterForPath), or the manual itself where no chapter does.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { CircleHelp } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { chapterForPath } from "@/server/manual/markdown";

export type HelpItem = { page: string; book: string; slug: string; title: string; tour: { target: string; text: string }[] };

export function ManualHelp({ items }: { items: HelpItem[] }) {
  const t = useTranslations("manual");
  const pathname = usePathname();
  const c = chapterForPath(items, pathname);
  const href = c ? `/admin/manual/${c.book}/${c.slug}` : "/admin/manual";
  const label = c ? t("helpFor", { title: c.title }) : t("title");
  return (
    <Link href={href} id="manual-help" aria-label={label} title={label} className={buttonVariants({ variant: "ghost", size: "icon" })}>
      <CircleHelp className="size-5" aria-hidden />
    </Link>
  );
}
