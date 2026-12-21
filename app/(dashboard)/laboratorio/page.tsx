import { LaboratoryWorkspace } from "@/components/laboratorio/laboratory-workspace";
import { apiServerFetch } from "@/app/api/client";
import type { LaboratorySampleDTO } from "@/app/api/contracts";
import {
  completeSampleAnalysisAction,
  receiveSampleAction,
  startSampleAnalysisAction,
} from "./actions";

export const instant = false;

export default async function LaboratoryPage() {
  const samples = await apiServerFetch<LaboratorySampleDTO[]>("/v1/amostras");
  const configuration = await apiServerFetch<{
    branding?: { primaryColor?: string };
  }>("/v1/configuracao-municipal");
  return (
    <LaboratoryWorkspace
      initialSamples={samples}
      primaryColor={configuration.branding?.primaryColor ?? "#006b4f"}
      receiveSample={receiveSampleAction}
      startSampleAnalysis={startSampleAnalysisAction}
      completeSampleAnalysis={completeSampleAnalysisAction}
    />
  );
}
