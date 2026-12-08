"use client";
// The page's language on <html> (T19.3): the root layout writes "bn" (it can't read the visitor's
// language cookie before the page streams); this puts the visitor's language there once it is known,
// so screen readers and the browser's translator read English pages as English.
import { useEffect } from "react";
import { useLocale } from "next-intl";

export function HtmlLang() {
  const locale = useLocale();
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return null;
}
