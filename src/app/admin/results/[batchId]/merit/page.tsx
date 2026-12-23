// /admin/results/[batchId]/merit — see _components/sheet-page.tsx.
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { SheetPage } from "../_components/sheet-page";

type Params = Promise<{ batchId: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default function Page({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  return (
    <Suspense fallback={<Skeleton className="h-[28rem] w-full" />}>
      <Sheet params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Sheet({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const sp = await searchParams;
  return <SheetPage batchId={Number((await params).batchId)} kind={one(sp.list) === "failed" ? "failed" : one(sp.list) === "meritAll" ? "meritAll" : "merit"} sectionId={Number(one(sp.section)) || undefined} />;
}
