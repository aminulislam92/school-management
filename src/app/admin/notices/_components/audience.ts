// "Class Six — A" etc. for a notice's audience (server pages).
type N = { audience: string; class: { nameBn: string; nameEn: string } | null; section: { name: string; class: { nameBn: string; nameEn: string } } | null };
export function audienceText(n: N, t: (k: string) => string, bn: boolean) {
  if (n.audience === "CLASS" && n.class) return `${t("audiences.CLASS")}: ${bn ? n.class.nameBn : n.class.nameEn}`;
  if (n.audience === "SECTION" && n.section) return `${t("audiences.SECTION")}: ${bn ? n.section.class.nameBn : n.section.class.nameEn} — ${n.section.name}`;
  return t(`audiences.${n.audience}`);
}
