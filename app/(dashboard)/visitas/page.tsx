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
    apiServerFetch<
      Array<{ id: string; inicio: string; fim: string; status: string }>
    >("/v1/planejamento/ciclos"),
  ]);
  const requestedCycle = ciclo
    ? cycles.find(
        (item) =>
          item.id === ciclo ||
          (item.inicio && cycleKey(municipalDateValue(item.inicio)) === ciclo),
      )
    : undefined;
  return (
    <VisitsWorkspace
      properties={properties}
      initialCycle={
        requestedCycle?.inicio
          ? cycleKey(municipalDateValue(requestedCycle.inicio))
          : ""
      }
      availableCycles={cycles
        .filter((item) => item.inicio && item.fim)
        .map(({ inicio, fim }) => ({ inicio, fim }))}
    />
  );
}
