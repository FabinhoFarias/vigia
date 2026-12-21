import { redirect } from "next/navigation";
import { apiServices } from "@/app/api/services";
import { userRoles, type Role } from "@/app/api/contracts";
import { getLegacyDigitizationRedirect } from "@/app/shared/identidade/permissions";

export const instant = false;

/** Mantém bookmarks antigos e encaminha cada perfil para seu workspace. */
export default async function LegacyDigitizationReportsPage() {
  const identity = await apiServices.currentUser();
  const role = userRoles.includes(identity.role as Role)
    ? (identity.role as Role)
    : "GESTOR";
  redirect(getLegacyDigitizationRedirect(role));
}
