import { connection } from "next/server";
import { apiServerFetch } from "@/app/api/client";
import {
  userRoles,
  type Role,
  type TaskDTO,
  type UserAccountDTO,
} from "@/app/api/contracts";
import { CyclePlanning } from "@/components/planejamento/cycle-planning";
import { apiServices } from "@/app/api/services";
import { municipalYear } from "@/app/shared/date-time";
import {
  addCycleAction,
  createCycleTaskAction,
  publishCycleAction,
  reviewCycleTaskAction,
  submitCycleTaskAction,
  updateCycleAction,
} from "./actions";

export const instant = false;

type PlanningSearchParams = Promise<{ ciclo?: string; ano?: string }>;

export default async function CycleActivitiesPage({
  searchParams,
}: {
  searchParams: PlanningSearchParams;
}) {
  await connection();
  const params = await searchParams;
  const currentYear = municipalYear();
  const requestedYear = Number(params.ano ?? currentYear);
  const year = Number.isInteger(requestedYear) ? requestedYear : currentYear;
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
    specificActivityCatalog?: string[];
  };
  const actions = selectedCycle
    ? await apiServices.cycleActions(selectedCycle.id)
    : [];
  const identity = await apiServices.currentUser();
  const role = userRoles.includes(identity.role as Role)
    ? (identity.role as Role)
    : "AGENTE_CAMPO";
  const [tasks, rawAces, rawBlocks] = selectedCycle
    ? await Promise.all([
        apiServices.tasks("", "", selectedCycle.id),
        role === "GESTOR" || role === "ADMIN"
          ? apiServerFetch<UserAccountDTO[]>("/v1/usuarios/aces")
          : Promise.resolve([]),
        role === "GESTOR" || role === "ADMIN"
          ? apiServices.blocks(selectedCycle.id)
          : Promise.resolve([]),
      ])
    : [[], [], []];
  const aces = rawAces.map((ace) => {
    const user = ace as UserAccountDTO & { nome?: string };
    return { id: user.id, name: user.name ?? user.nome ?? user.id };
  });
  const blockAssignments = rawBlocks as Array<{
    bairro?: string;
    aceId?: string | null;
  }>;
  const normalizeTerritory = (value: string) =>
    value.trim().toLocaleLowerCase("pt-BR");
  const territoryAceMap = Object.fromEntries(
    (territories as Array<{ id: string; name?: string; nome?: string }>).map(
      (territory) => {
        const territoryName = territory.name ?? territory.nome ?? territory.id;
        const linkedAceIds = [
          ...new Set(
            blockAssignments
              .filter(
                (block) =>
                  normalizeTerritory(block.bairro ?? "") ===
                  normalizeTerritory(territoryName),
              )
              .map((block) => block.aceId)
              .filter((aceId): aceId is string => Boolean(aceId)),
          ),
        ];
        return [territory.id, linkedAceIds];
      },
    ),
  );

  return (
    <CyclePlanning
      key={`${selectedCycle?.id ?? "sem-ciclo"}:${JSON.stringify(selectedCycle)}:${JSON.stringify(actions)}`}
      apiData={{
        cycles,
        selectedCycleId: selectedCycle?.id,
        year,
        territories,
        territoryAceMap,
        actions,
        municipality: configuration.municipio,
        activityCatalog: configuration.activityCatalog,
        specificActivityCatalog: configuration.specificActivityCatalog,
      }}
      updateCycle={updateCycleAction}
      publishCycle={publishCycleAction}
      addAction={addCycleAction}
      role={role}
      actorId={identity.id}
      tasks={tasks as TaskDTO[]}
      aces={aces}
      createTask={createCycleTaskAction}
      submitTask={submitCycleTaskAction}
      reviewTask={reviewCycleTaskAction}
    />
  );
}
