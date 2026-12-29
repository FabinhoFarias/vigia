import { LaboratoryWorkspace } from "@/components/laboratorio/laboratory-workspace";
import { apiServerFetch, ApiServerFetchError } from "@/app/api/client";
import type { LaboratorySampleDTO } from "@/app/api/contracts";
import {
  completeSampleAnalysisAction,
  receiveSampleAction,
  startSampleAnalysisAction,
} from "./actions";

export const instant = false;

export default async function LaboratoryPage() {
  const samples = await apiServerFetch<LaboratorySampleDTO[]>("/v1/amostras");
  let primaryColor = "#006b4f";
  try {
    const configuration = await apiServerFetch<{
      branding?: { primaryColor?: string };
    }>("/v1/configuracao-municipal");
    primaryColor = configuration.branding?.primaryColor ?? primaryColor;
  } catch (error) {
    // Configuração municipal é restrita ao ADMIN. A identidade visual é
    // complementar e não pode impedir o acesso do perfil Laboratorista.
    if (!(error instanceof ApiServerFetchError) || error.status !== 403)
      throw error;
  }
  return (
    <LaboratoryWorkspace
      initialSamples={samples}
      primaryColor={primaryColor}
      receiveSample={receiveSampleAction}
      startSampleAnalysis={startSampleAnalysisAction}
      completeSampleAnalysis={completeSampleAnalysisAction}
    />
  );
}
