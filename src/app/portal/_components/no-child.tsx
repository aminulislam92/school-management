import { getTranslations } from "next-intl/server";
import { Card, CardContent } from "@/components/ui/card";

/** A guardian whose children all left (or a student no longer studying): nothing to show. */
export async function NoChild() {
  const t = await getTranslations("portal");
  return (
    <Card id="no-child">
      <CardContent className="space-y-1 pt-6 text-sm">
        <p className="font-medium">{t("noChildTitle")}</p>
        <p className="text-muted-foreground">{t("noChildText")}</p>
      </CardContent>
    </Card>
  );
}
