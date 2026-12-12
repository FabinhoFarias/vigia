import type { MunicipalCatalogRepository } from "../../../application/ports/outbound/municipal-catalog-repository";
import type { CycleRecord } from "../../../domain/planning/cycle";
import type { MapBoundsRecord } from "../../../domain/geography/map-bounds";
import type { MunicipalityOrganizationRecord } from "../../../domain/organization/organization";
import type { MunicipalUserRecord } from "../../../domain/identity/municipal-user";
import {
  UserAccount,
  type UserAccountRecord,
  type UserRole,
} from "../../../domain/identity/user-account";
import type { SampleRecord } from "../../../domain/laboratory/sample-record";
import type { StockProductRecord } from "../../../domain/inventory/stock-product";
import type { TerritoryRecord } from "../../../domain/geography/territory";
import type { MunicipalAgentLocationEvent } from "../../../domain/geography/location-event";
import { mockApiData } from "../../../../database/mock";
import {
  mockOrganizations,
  secretaryForUnit,
  unitScopeForTerritory,
} from "../../../../database/mock/data/organization";
import {
  mockLocationEvents,
  mockMapBounds,
} from "../../../../database/mock/data/hotspots";

/** Adapter do catálogo de demonstração em memória. */
export class MockMunicipalCatalogRepository
  implements
    MunicipalCatalogRepository<
      MunicipalUserRecord,
      TerritoryRecord,
      CycleRecord,
      SampleRecord,
      StockProductRecord,
      MunicipalityOrganizationRecord,
      MunicipalAgentLocationEvent,
      MapBoundsRecord
    >
{
  users() {
    return mockApiData.usuarios.map((user) => {
      const account = UserAccount.rehydrate({
        id: user.id,
        name: user.name,
        email: user.email,
        cpf: user.cpf,
        role: user.role as UserRole,
        territory: user.territory,
        municipality: user.municipality,
        mfa: user.mfa,
        status: user.status === "INATIVO" ? "Inativo" : "Ativo",
        lastAccess: user.lastAccess,
        ...(user.lastSync ? { lastSync: user.lastSync } : {}),
        ...(user.operationalFunctions
          ? {
              operationalFunctions:
                user.operationalFunctions as UserAccountRecord["operationalFunctions"],
            }
          : {}),
      });
      return {
        ...user,
        name: account.name,
        email: account.email,
        status: account.status.toLocaleUpperCase("pt-BR"),
      };
    });
  }
  territories() {
    return mockApiData.territorios;
  }
  cycles() {
    return mockApiData.ciclos;
  }
  samples() {
    return mockApiData.amostras;
  }
  stock() {
    return mockApiData.estoque;
  }
  organizations() {
    return mockOrganizations;
  }
  locationEvents() {
    return mockLocationEvents;
  }
  mapBounds(municipalityId: string) {
    return mockMapBounds[municipalityId as keyof typeof mockMapBounds] ?? null;
  }
  secretaryForUnit(unitId: string) {
    return secretaryForUnit(unitId);
  }
  unitScopeForTerritory(municipalityId: string, zone: string | undefined) {
    return unitScopeForTerritory(municipalityId, zone);
  }
  addCycle(cycle: CycleRecord) {
    mockApiData.ciclos.push(
      cycle as unknown as (typeof mockApiData.ciclos)[number],
    );
  }
}
