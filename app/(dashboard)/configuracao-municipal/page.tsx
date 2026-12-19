import { MunicipalConfiguration } from "@/components/administracao/municipal-configuration";
import { apiServices } from "@/app/api/services";
import { redirect } from "next/navigation";
import { userRoles, type Role } from "@/app/api/contracts";
import {
  canAccessPath,
  getRoleHomeRoute,
} from "@/app/shared/identidade/permissions";
import { updateMunicipalWorkSchedule } from "./actions";

export const instant = false;

export default async function MunicipalConfigurationPage() {
  const identity = await apiServices.currentUser();
  const role = userRoles.includes(identity.role as Role)
    ? (identity.role as Role)
    : null;
  if (!role) redirect("/login");
  if (!canAccessPath(role, "/configuracao-municipal"))
    redirect(getRoleHomeRoute(role));

  const configuration = await apiServices.municipalConfiguration();
  return (
    <MunicipalConfiguration
      apiData={configuration}
      updateWorkScheduleAction={updateMunicipalWorkSchedule}
    />
  );
}
