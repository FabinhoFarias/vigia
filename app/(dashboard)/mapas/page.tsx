import { MapsWorkspace } from "@/components/operacao/maps-workspace";
import { apiServices } from "@/app/api/services";

export const instant = false;

export default async function MapsPage({
  searchParams,
}: {
  searchParams: Promise<{ cicloId?: string }>;
}) {
  const { cicloId = "" } = await searchParams;
  const [maps, hotspots, aceMap, properties, cycles] = await Promise.all([
    apiServices.maps(),
    apiServices.hotspots(cicloId),
    apiServices.aceMap(),
    apiServices.properties("?limit=200"),
    apiServices.cycles(2026),
  ]);
  return (
    <MapsWorkspace
      apiData={{ maps, hotspots, aceMap, properties, cycles, cicloId }}
    />
  );
}
