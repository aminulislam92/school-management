// /admin/students/[id]/class-fix — T2.21: a student admitted to the wrong class, moved to the right
// one in this session (class, section, roll, group and subjects, by the admission rules). Shows what
// would change first; refuses while money paid, marks or results are on record.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { admissionOptions } from "@/server/students/admission";
import { classFixBlocks } from "@/server/students/class-correction";
import { classFixAction } from "@/server/students/class-fix-actions";
import { getStudentForEdit } from "@/server/students/edit";
import { ClassFixForm } from "./class-fix-form";

type Params = Promise<{ id: string }>;

export default function ClassFixPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<Skeleton className="h-[30rem] w-full max-w-4xl" />}>
      <ClassFix params={params} />
    </Suspense>
  );
}

async function ClassFix({ params }: { params: Params }) {
  await requirePermission("student.write");
  const { sdb } = await getSchoolDb();
  const id = Number((await params).id);
  const s = Number.isInteger(id) && id > 0 ? await getStudentForEdit(sdb, id) : null;
  if (!s?.enrollment) notFound();
  const e = s.enrollment;
  const t = await getTranslations("classFix");
  const bn = (await getLocale()) === "bn";
  const [all, blocks, now] = await Promise.all([
    admissionOptions(sdb),
    classFixBlocks(sdb, e.id),
    sdb.enrollment.findUniqueOrThrow({ where: { id: e.id }, select: { roll: true, class: { select: { nameBn: true, nameEn: true, level: true } }, section: { select: { name: true } } } }),
  ]);
  // this session only, every other class of its kind (school / college)
  const college = now.class.level === "HIGHER_SECONDARY";
  const classes = all.classes.filter((c) => c.id !== e.classId && (c.level === "HIGHER_SECONDARY") === college);
  const options = {
    ...all,
    sessions: all.sessions.filter((x) => x.id === e.sessionId),
    classes,
    sections: all.sections.filter((x) => classes.some((c) => c.id === x.classId)),
    electives: all.electives.filter((x) => classes.some((c) => c.id === x.classId)),
  };
  const initial = { "enrollment.sessionId": String(e.sessionId), "enrollment.roll": "" };

  return (
    <div className="max-w-4xl space-y-4">
      <Link href={`/admin/students/${s.id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        {t("back")}
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">{t("title", { name: bn ? s.nameBn : s.nameEn })}</h1>
        <p className="text-sm text-muted-foreground">
          {t("now", { cls: bn ? now.class.nameBn : now.class.nameEn, section: now.section.name, roll: now.roll })}
        </p>
      </div>
      <p className="max-w-prose text-sm text-muted-foreground">{t("hint")}</p>
      <p className="max-w-prose text-sm" id="to-session-fix">
        {t("wrongSession")}{" "}
        <Link href={`/admin/students/session-fix?from=${e.sessionId}&class=${e.classId}`} className="text-primary underline-offset-4 hover:underline">{t("toSessionFix")}</Link>
      </p>
      <ClassFixForm options={options} initial={initial} blocked={blocks} action={classFixAction.bind(null, s.id)} />
    </div>
  );
}
