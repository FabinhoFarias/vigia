import { SimulationDashboard } from "@/components/planejamento/simulation-dashboard";
import { apiServices } from "@/app/api/services";

export const instant = false;

export default async function SimulationPage() {
  const [territories, cycles] = await Promise.all([
    apiServices.territories(),
    apiServices.cycles(),
  ]);
  const activeCycle = cycles.find((cycle) => cycle.status === "ATIVO");
  if (!activeCycle) throw new Error("Não há ciclo ativo cadastrado.");
  const coverage = await apiServices.dashboard(activeCycle.id);
  const users = await apiServices.users();
  const stock = await apiServices.stock();
  const municipality = (await apiServices.municipalConfiguration()) as {
    municipio: string;
    state: string;
  };
  return (
    <SimulationDashboard
      apiData={{
        territories,
        coverage,
        users,
        stock,
        municipality: {
          name: municipality.municipio,
          state: municipality.state,
        },
      }}
    />
  );
}
