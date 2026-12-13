import type { Territory, TerritoryKind } from "../domain/territory";

export interface TerritoryReader {
  list(municipalityId: string, kind?: TerritoryKind): Territory[];
  get(municipalityId: string, territoryId: string): Territory | null;
}
