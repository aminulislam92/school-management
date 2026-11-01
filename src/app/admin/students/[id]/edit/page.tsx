import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { admissionOptions } from "@/server/students/admission";
import { getStudentForEdit } from "@/server/students/edit";
import { updateStudentAction } from "@/server/students/edit-actions";
import { EditStudentForm } from "./edit-form";

type Params = Promise<{ id: string }>;

export default function EditStudentPage({ params }: { params: Params }) {
  return (
    <div className="space-y-6">
      <Suspense fallback={<Skeleton className="h-[40rem] w-full max-w-4xl" />}>
        <Edit params={params} />
      </Suspense>
    </div>
  );
}

async function Edit({ params }: { params: Params }) {
  await requirePermission("student.write");
  const { sdb } = await getSchoolDb();
  const id = Number((await params).id);
  const s = Number.isInteger(id) && id > 0 ? await getStudentForEdit(sdb, id) : null; // through sdb: other schools' ids aren't found
  if (!s?.enrollment) notFound();
  const e = s.enrollment;
  const t = await getTranslations("studentEdit");
  const bn = (await getLocale()) === "bn";

  // Only this year's class and session: moving to another class is promotion, not an edit.
  const [all, current] = await Promise.all([
    admissionOptions(sdb),
    sdb.section.findUnique({ where: { id: e.sectionId }, select: { id: true, classId: true, name: true, version: true, shift: true, groupId: true, capacity: true, class: { select: { id: true, nameBn: true, nameEn: true, level: true, order: true, hasGroups: true } } } }),
  ]);
  if (!current) notFound();
  const sections = all.sections.filter((x) => x.classId === e.classId);
  // Their section may have been switched off since: still show it, or the form would quietly pick another.
  const { class: cls, ...currentSection } = current;
  if (!sections.some((x) => x.id === current.id)) sections.unshift(currentSection);
  const options = {
    ...all,
    sessions: all.sessions.filter((x) => x.id === e.sessionId),
    classes: [cls],
    sections,
    electives: all.electives.filter((x) => x.classId === e.classId),
  };

  return (
    <div className="space-y-4">
      <Link href={`/admin/students/${s.id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        {t("back")}
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">{t("title", { name: bn ? s.nameBn : s.nameEn })}</h1>
        <p className="font-mono text-sm text-muted-foreground">{s.studentCode}</p>
      </div>
      <EditStudentForm studentId={s.id} enrollmentId={e.id} options={options} initial={s.values} action={updateStudentAction.bind(null, s.id)} />
    </div>
  );
}
