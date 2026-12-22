import { VisitsWorkspace } from "@/components/visitas/visits-workspace";
import { apiServerFetch } from "@/app/api/client";
import type { SectorPropertyDTO } from "@/app/api/contracts";
import { cycleKey } from "@/app/shared/visitas/visit-presentation";
import { municipalDateValue } from "@/app/shared/date-time";

export const instant = false;

export default async function VisitsPage({
  searchParams,
}: {
  searchParams: Promise<{ ciclo?: string }>;
}) {
  const [{ ciclo }, properties, cycles] = await Promise.all([
    searchParams,
    apiServerFetch<SectorPropertyDTO[]>("/v1/imoveis"),
    apiServerFetch<Array<{ id: string; inicio: string; status: string }>>(
      "/v1/planejamento/ciclos",
    ),
  ]);
  const activeCycle = cycles.find((item) => item.status === "ATIVO");
  const activeCycleKey = activeCycle?.inicio
    ? cycleKey(municipalDateValue(activeCycle.inicio))
    : cycleKey(new Date());
  return (
    <VisitsWorkspace
      properties={properties}
      initialCycle={ciclo ?? activeCycleKey}
    />
  );
}
