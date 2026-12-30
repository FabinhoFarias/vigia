import { MunicipalConfiguration } from "@/components/administracao/municipal-configuration";
import { apiServices } from "@/app/api/services";
import { redirect } from "next/navigation";
import { ApiServerFetchError } from "@/app/api/client";
import {
  createInstitutionalEmailConfiguration,
  updateInstitutionalDomain,
  updateMunicipalConfiguration,
  updateMunicipalWorkSchedule,
} from "./actions";

export const instant = false;

export default async function MunicipalConfigurationPage() {
  let configuration;
  try {
    // O endpoint valida o papel ADMIN. O layout já validou a sessão; repetir
    // /auth/me aqui fazia uma segunda verificação Prisma concorrente.
    configuration = await apiServices.municipalConfiguration();
  } catch (error) {
    if (error instanceof ApiServerFetchError && error.status === 401)
      redirect("/login");
    if (error instanceof ApiServerFetchError && error.status === 403)
      redirect("/painel");
    throw error;
  }
  return (
    <MunicipalConfiguration
      apiData={configuration}
      updateWorkScheduleAction={updateMunicipalWorkSchedule}
      updateMunicipalConfigurationAction={updateMunicipalConfiguration}
      updateInstitutionalDomainAction={updateInstitutionalDomain}
      createInstitutionalEmailConfigurationAction={
        createInstitutionalEmailConfiguration
      }
    />
  );
}
