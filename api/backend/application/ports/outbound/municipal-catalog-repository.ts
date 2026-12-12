/** Porta de leitura/escrita dos catálogos municipais usados pela API. */
export interface MunicipalCatalogRepository<
  TUser,
  TTerritory,
  TCycle extends { id: string; municipalityId: string; inicio: string },
  TSample,
  TStock,
  TOrganization,
  TLocationEvent,
  TMapBounds,
> {
  users(): readonly TUser[];
  territories(): readonly TTerritory[];
  cycles(): readonly TCycle[];
  samples(): readonly TSample[];
  stock(): readonly TStock[];
  organizations(): readonly TOrganization[];
  locationEvents(): readonly TLocationEvent[];
  mapBounds(municipalityId: string): TMapBounds | null;
  secretaryForUnit(unitId: string): string | undefined;
  unitScopeForTerritory(
    municipalityId: string,
    zone: string | undefined,
  ): string | null;
  addCycle(cycle: TCycle): void;
}
