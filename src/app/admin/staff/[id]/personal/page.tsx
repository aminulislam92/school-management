// /admin/staff/[id]/personal — who they are, an emergency contact, and both addresses (T11.2).
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { saveAddressAction, saveContactAction, savePersonalAction } from "@/server/staff/profile-actions";
import { AddressForm, ContactForm, PersonalForm } from "../../_components/profile-forms";
import { loadProfile, ProfileHead } from "../_components/profile-page";

type Params = Promise<{ id: string }>;

export default function PersonalPage({ params }: { params: Params }) {
  return (
    <div className="max-w-4xl space-y-4">
      <Suspense fallback={<Skeleton className="h-[36rem] w-full" />}>
        <Personal params={params} />
      </Suspense>
    </div>
  );
}

/** A saved place → the address picker's field names (present.division …). */
const placeValues = (side: "present" | "permanent", place: unknown) =>
  place && typeof place === "object" ? Object.fromEntries(Object.entries(place as Record<string, unknown>).map(([k, x]) => [`${side}.${k}`, String(x ?? "")])) : {};

async function Personal({ params }: { params: Params }) {
  const { p } = await loadProfile(params);
  const t = await getTranslations("staffProfile");
  const s = (x: string | number | null | undefined) => (x === null || x === undefined ? "" : String(x));
  return (
    <>
      <ProfileHead p={p} />
      <Card>
        <CardHeader><CardTitle className="text-base">{t("personalTitle")}</CardTitle></CardHeader>
        <CardContent>
          <PersonalForm
            action={savePersonalAction.bind(null, p.id)}
            initial={{ fatherName: s(p.fatherName), motherName: s(p.motherName), dateOfBirth: s(p.dateOfBirth), gender: s(p.gender), religion: s(p.religion), bloodGroup: s(p.bloodGroup), maritalStatus: s(p.maritalStatus), nid: s(p.nid), tin: s(p.tin) }}
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-base">{t("contactTitle")}</CardTitle></CardHeader>
        <CardContent>
          <ContactForm action={saveContactAction.bind(null, p.id)} initial={{ emergencyName: s(p.emergencyName), emergencyRelation: s(p.emergencyRelation), emergencyPhone: s(p.emergencyPhone) }} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-base">{t("addressTitle")}</CardTitle></CardHeader>
        <CardContent>
          <AddressForm
            action={saveAddressAction.bind(null, p.id)}
            initial={{ presentAddress: s(p.presentAddress), permanentAddress: s(p.permanentAddress), ...placeValues("present", p.presentPlace), ...placeValues("permanent", p.permanentPlace) }}
          />
        </CardContent>
      </Card>
    </>
  );
}
