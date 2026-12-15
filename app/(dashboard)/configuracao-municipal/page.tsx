import { MunicipalConfiguration } from "@/components/administracao/municipal-configuration";
import { apiServices } from "@/app/api/services";
import { updateMunicipalWorkSchedule } from "./actions";

export const instant = false;

export default async function MunicipalConfigurationPage() {
  const configuration = await apiServices.municipalConfiguration();
  return (
    <MunicipalConfiguration
      apiData={configuration}
      updateWorkScheduleAction={updateMunicipalWorkSchedule}
    />
  );
}
