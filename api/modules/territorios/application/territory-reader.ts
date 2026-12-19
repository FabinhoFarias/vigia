import type { MapBoundsRecord } from "../domain/map-bounds";
import type { MunicipalAgentLocationEvent } from "../domain/location-event";
import type { TerritoryRecord } from "../domain/operational-territory";

export interface TerritoryReader {
  list(
    municipalityId: string,
  ): Promise<readonly import("../domain/territory").Territory[]>;
  get(
    municipalityId: string,
    territoryId: string,
  ): Promise<import("../domain/territory").Territory | null>;
  listTerritories(municipalityId: string): Promise<readonly TerritoryRecord[]>;
  mapBounds(municipalityId: string): Promise<MapBoundsRecord | null>;
  listLocationEvents(
    municipalityId: string,
    filters?: { agentIds?: readonly string[] },
  ): Promise<readonly MunicipalAgentLocationEvent[]>;
}
