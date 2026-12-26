"use client";

import { useTransition } from "react";
import { useLocale } from "next-intl";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { setLocale } from "@/i18n/actions";

/** `short`: on a phone "EN" / "বাং" (the full name is read out), for a crowded top bar (T7.13). */
export function LocaleSwitcher({ short = false }: { short?: boolean }) {
  const locale = useLocale();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const next = locale === "bn" ? "en" : "bn";

  return (
    <Button
      variant="outline"
      size="sm"
      disabled={isPending}
      lang={next}
      aria-label={short ? (next === "en" ? "English" : "বাংলা") : undefined}
      className={short ? "max-sm:px-2" : undefined}
      onClick={() =>
        startTransition(async () => {
          await setLocale(next);
          router.refresh();
        })
      }
    >
      {short ? (
        <>
          <span className="sm:hidden" aria-hidden>{next === "en" ? "EN" : "বাং"}</span>
          <span className="max-sm:hidden">{next === "en" ? "English" : "বাংলা"}</span>
        </>
      ) : next === "en" ? "English" : "বাংলা"}
    </Button>
  );
}
