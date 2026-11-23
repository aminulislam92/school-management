// /admin/students/[id]/testimonial — give a testimonial (প্রশংসাপত্র, T13.4): the board exam the
// student passed and their result, then it is in the register and printed from the profile.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requireFeature, requirePermission } from "@/server/auth/dal";
import { issueTestimonialAction } from "@/server/certificates/certificate-actions";
import { testimonialStart } from "@/server/certificates/testimonial";
import { TestimonialForm } from "./testimonial-form";

type Params = Promise<{ id: string }>;

export default function TestimonialPage({ params }: { params: Params }) {
  return (
    <div className="space-y-6">
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-2xl" />}>
        <Testimonial params={params} />
      </Suspense>
    </div>
  );
}

async function Testimonial({ params }: { params: Params }) {
  await requirePermission("certificate.print");
  await requireFeature("certificates");
  await connection(); // this year, for the form
  const { sdb } = await getSchoolDb();
  const id = Number((await params).id);
  const start = Number.isInteger(id) && id > 0 ? await testimonialStart(sdb, id) : null; // through sdb: other schools' ids aren't found
  if (!start) notFound();
  const t = await getTranslations("testimonialPage");
  const bn = (await getLocale()) === "bn";
  const s = start.student;
  return (
    <div className="max-w-2xl space-y-4">
      <Link href={`/admin/students/${s.id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        {t("back")}
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">{t("title", { name: bn ? s.nameBn : s.nameEn })}</h1>
        <p className="text-sm text-muted-foreground">
          <span className="font-mono">{s.studentCode}</span>
          {s.class && ` · ${bn ? s.class.nameBn : s.class.nameEn}`}
          {s.session && ` · ${s.session}`}
        </p>
      </div>
      <Card>
        <CardContent className="pt-6">
          <TestimonialForm studentId={s.id} initial={start.initial} action={issueTestimonialAction.bind(null, s.id)} />
        </CardContent>
      </Card>
      <p className="text-sm text-muted-foreground">{t("note")}</p>
    </div>
  );
}
