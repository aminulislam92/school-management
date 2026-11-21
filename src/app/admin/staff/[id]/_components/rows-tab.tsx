// One list tab of the staff profile (T11.2): exams passed, trainings, or earlier jobs — each row with
// its words for the list and its own bound save / remove actions.
import { getTranslations } from "next-intl/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { removeRowAction, saveRowAction } from "@/server/staff/profile-actions";
import { RowsEditor, type RowKind } from "../../_components/profile-forms";
import { profileRows } from "../../_components/profile-rows";
import { loadProfile, ProfileHead } from "./profile-page";

export async function RowsTab({ params, kind }: { params: Promise<{ id: string }>; kind: RowKind }) {
  const { p } = await loadProfile(params);
  const t = await getTranslations("staffProfile");
  const rows = await profileRows(p, kind, (id) => ({ edit: saveRowAction.bind(null, p.id, kind, id), remove: removeRowAction.bind(null, p.id, kind, id) }));

  return (
    <>
      <ProfileHead p={p} />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t(`${kind}Title`)}</CardTitle>
          <CardDescription>{t(`${kind}Hint`)}</CardDescription>
        </CardHeader>
        <CardContent>
          <RowsEditor key={rows.map((r) => r.id).join(",")} kind={kind} rows={rows} addAction={saveRowAction.bind(null, p.id, kind, 0)} />
        </CardContent>
      </Card>
    </>
  );
}
