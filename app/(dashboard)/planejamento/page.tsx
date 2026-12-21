import { connection } from "next/server";
import { CyclePlanning } from "@/components/planejamento/cycle-planning";
import { apiServices } from "@/app/api/services";
import {
  addCycleAction,
  createCycleAction,
  publishCycleAction,
  updateCycleAction,
} from "./actions";

export const instant = false;

type PlanningSearchParams = Promise<{ ciclo?: string; ano?: string }>;

export default async function PlanejamentoPage({
  searchParams,
}: {
  searchParams: PlanningSearchParams;
}) {
  await connection();
  const params = await searchParams;
  const requestedYear = Number(params.ano ?? new Date().getFullYear());
  const year = Number.isInteger(requestedYear)
    ? requestedYear
    : new Date().getFullYear();
  const cycles = (await apiServices.cycles(year)) as Array<{
    id: string;
    status: string;
  }>;
  const selectedCycle =
    cycles.find((cycle) => cycle.id === params.ciclo) ??
    cycles.find((cycle) => cycle.status === "ATIVO") ??
    cycles[0];
  const territories = await apiServices.territories();
  const configuration = (await apiServices.municipalConfiguration()) as {
    municipio: string;
    activityCatalog?: string[];
  };
  const actions = selectedCycle
    ? await apiServices.cycleActions(selectedCycle.id)
    : [];

  return (
    <CyclePlanning
      key={`${selectedCycle?.id ?? "sem-ciclo"}:${JSON.stringify(selectedCycle)}:${JSON.stringify(actions)}`}
      apiData={{
        cycles,
        selectedCycleId: selectedCycle?.id,
        year,
        territories,
        actions,
        municipality: configuration.municipio,
        activityCatalog: configuration.activityCatalog,
      }}
      createCycle={createCycleAction}
      updateCycle={updateCycleAction}
      publishCycle={publishCycleAction}
      addAction={addCycleAction}
    />
  );
}
