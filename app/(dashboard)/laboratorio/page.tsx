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
  return (
    <LaboratoryWorkspace
      initialSamples={samples}
      receiveSample={receiveSampleAction}
      startSampleAnalysis={startSampleAnalysisAction}
      completeSampleAnalysis={completeSampleAnalysisAction}
    />
  );
}
