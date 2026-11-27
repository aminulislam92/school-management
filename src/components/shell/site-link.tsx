// "Website" in the school panel's top bar: the school's own public site ("/" on this host) in a
// new tab, so the office can check what parents see. An icon only on small screens.
import { getTranslations } from "next-intl/server";
import { Globe } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

export async function SiteLink() {
  const t = await getTranslations("nav");
  const label = t("website");
  return (
    <a href="/" target="_blank" rel="noopener" title={label} aria-label={label} id="school-site-link" className={buttonVariants({ variant: "ghost", size: "sm", className: "gap-1.5 px-2" })}>
      <Globe className="size-4" />
      <span className="hidden sm:inline">{label}</span>
    </a>
  );
}
