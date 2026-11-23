// /admin/staff/[id]/experience — the staff profile's experience list (T11.2).
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { RowsTab } from "../_components/rows-tab";

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="max-w-4xl space-y-4">
      <Suspense fallback={<Skeleton className="h-[24rem] w-full" />}>
        <RowsTab params={params} kind="experience" />
      </Suspense>
    </div>
  );
}
