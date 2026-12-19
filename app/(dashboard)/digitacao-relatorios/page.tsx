import { DigitizationWorkspace } from "@/components/digitacao/digitization-workspace";
import { apiServerFetch } from "@/app/api/client";
import { apiServices } from "@/app/api/services";
import { createManualEntryAction, generateConsolidatedReport } from "./actions";

export const instant = false;

export default async function DigitizationReportsPage() {
  const [properties, aces, cycles, entries] = await Promise.all([
    apiServerFetch<unknown[]>("/v1/imoveis?limit=200"),
    apiServerFetch<unknown[]>("/v1/usuarios/aces"),
    apiServerFetch<Array<{ id: string; inicio: string; status: string }>>(
      "/v1/planejamento/ciclos",
    ),
    apiServerFetch<unknown[]>("/v1/fichas-manuais").catch(() => []),
  ]);
  let weekly: unknown;
  let reportUnavailable = false;
  try {
    weekly = await apiServices.reportForPeriod("SEMANA", "2026-W47");
  } catch {
    reportUnavailable = true;
  }
  return (
    <DigitizationWorkspace
      apiData={{ properties, aces, cycles, entries }}
      reportAction={generateConsolidatedReport}
      saveManualEntry={createManualEntryAction}
      initialReport={weekly}
      initialReportUnavailable={reportUnavailable}
    />
  );
}
