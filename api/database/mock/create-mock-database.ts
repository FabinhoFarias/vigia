import { mockLocationEvents, mockMapBounds } from "./data/hotspots";
import {
  mockOrganizations,
  mockOrganizationScopesByUser,
} from "./data/organization";
import { properties } from "./data/properties";
import { mockSanitation, mockRecifeSanitation } from "./data/sanitation";
import { mockApiData } from ".";

export interface InMemoryMockDatabase {
  api: typeof mockApiData;
  properties: typeof properties;
  organizations: typeof mockOrganizations;
  userScopes: typeof mockOrganizationScopesByUser;
  locationEvents: typeof mockLocationEvents;
  mapBounds: typeof mockMapBounds;
  sanitation: Array<Record<string, unknown>>;
}

export type InMemoryMockDatabaseSeed = Partial<InMemoryMockDatabase>;

/** Cria um conjunto de dados mutável e isolado para uma instância da API. */
export function createMockDatabase(
  seed: InMemoryMockDatabaseSeed = {},
): InMemoryMockDatabase {
  return {
    api: structuredClone(seed.api ?? mockApiData),
    properties: structuredClone(seed.properties ?? properties),
    organizations: structuredClone(seed.organizations ?? mockOrganizations),
    userScopes: structuredClone(
      seed.userScopes ?? mockOrganizationScopesByUser,
    ),
    locationEvents: structuredClone(seed.locationEvents ?? mockLocationEvents),
    mapBounds: structuredClone(seed.mapBounds ?? mockMapBounds),
    sanitation: structuredClone(
      seed.sanitation ?? [...mockSanitation, ...mockRecifeSanitation],
    ),
  };
}
