// The main domain's home page in search results and shared links: the product's name, what it
// does and the price, in the reader's language, kept at the main domain's own address.
import "server-only";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { getProductSite } from "./product-site";

export async function productMetadata(): Promise<Metadata> {
  await connection(); // request time first: the settings are read with the clock
  const h = await headers();
  const [t, format, locale, site] = await Promise.all([getTranslations("productSite"), getFormatter(), getLocale(), getProductSite()]);
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const proto = h.get("x-forwarded-proto") ?? (process.env.NODE_ENV === "production" ? "https" : "http");
  const title = t("metaTitle");
  const description = t("metaDescription", { price: format.number(site.pricePerStudent) });
  const image = { url: "/product/dashboard.jpg", width: 1600, height: 1000, alt: title };
  return {
    metadataBase: new URL(`${proto}://${host}`),
    title: { absolute: title },
    description,
    applicationName: t("brand"),
    alternates: { canonical: "/" },
    openGraph: { type: "website", siteName: t("brand"), title, description, url: "/", locale: locale === "bn" ? "bn_BD" : "en_US", images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image.url] },
    robots: { index: true, follow: true },
  };
}
