// The school's facts for Google on its home page (T19.3): schema.org "School" as JSON-LD, from the
// profile and the website settings, on the school's own address (src/server/school/seo-text.ts).
import { forSchool } from "@/server/db/school-db";
import { schoolSeo } from "@/server/school/seo";
import { jsonLdText, schoolJsonLd } from "@/server/school/seo-text";
import { fileUrl } from "@/server/storage";

export async function SchoolJsonLd() {
  const s = await schoolSeo();
  if (!s || s.school.status !== "ACTIVE") return null;
  const sdb = forSchool(s.school.id);
  const [school, site] = await Promise.all([
    sdb.school.findFirst({ select: { nameBn: true, nameEn: true, logoUrl: true, phone: true, email: true, addressLine: true, upazila: true, district: true, eiin: true } }),
    sdb.schoolWebsite.findFirst({ select: { about: true, tagline: true, foundedYear: true, facebookUrl: true, youtubeUrl: true } }),
  ]);
  if (!school) return null;
  const data = schoolJsonLd({
    ...school,
    origin: s.origin,
    logo: fileUrl(school.logoUrl),
    about: site?.tagline || site?.about || null,
    foundedYear: site?.foundedYear ?? null,
    links: [site?.facebookUrl ?? null, site?.youtubeUrl ?? null],
  });
  // JSON-LD for search engines; "<" is escaped (jsonLdText), so nothing the school typed can break out
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdText(data) }} />;
}
