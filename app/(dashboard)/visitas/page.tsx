import { VisitsWorkspace } from "@/components/visitas/visits-workspace";
import { apiServerFetch } from "@/app/api/client";
import type { SectorPropertyDTO } from "@/app/api/contracts";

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
  const activeStart = activeCycle?.inicio
    ? new Date(`${activeCycle.inicio}T12:00:00`)
    : new Date();
  const activeCycleKey = `${activeStart.getFullYear()}-${Math.floor(activeStart.getMonth() / 2) + 1}`;
  return (
    <VisitsWorkspace
      properties={properties}
      initialCycle={ciclo ?? activeCycleKey}
    />
  );
}
