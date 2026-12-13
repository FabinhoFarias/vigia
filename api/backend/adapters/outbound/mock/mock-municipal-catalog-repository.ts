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
import type { InMemoryMockDatabase } from "../../../../database/mock/create-mock-database";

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
  constructor(private readonly database: InMemoryMockDatabase) {}

  users() {
    return this.database.api.usuarios.map((user) => {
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
    return this.database.api.territorios;
  }
  cycles() {
    return this.database.api.ciclos;
  }
  samples() {
    return this.database.api.amostras;
  }
  stock() {
    return this.database.api.estoque;
  }
  organizations() {
    return this.database.organizations;
  }
  locationEvents() {
    return this.database.locationEvents;
  }
  mapBounds(municipalityId: string) {
    return (
      this.database.mapBounds[
        municipalityId as keyof typeof this.database.mapBounds
      ] ?? null
    );
  }
  secretaryForUnit(unitId: string) {
    for (const organization of this.database.organizations) {
      const unit = organization.unidades.find((item) => item.id === unitId);
      if (unit) return unit.secretariaId;
    }
    return undefined;
  }
  unitScopeForTerritory(municipalityId: string, zone: string | undefined) {
    const rural = zone?.toLocaleLowerCase("pt-BR") === "rural";
    const organization = this.database.organizations.find(
      (item) => item.municipalityId === municipalityId,
    );
    return (
      organization?.unidades.find((unit) =>
        rural ? unit.id.includes("rural") : unit.id.includes("urbana"),
      )?.id ?? null
    );
  }
  addCycle(cycle: CycleRecord) {
    this.database.api.ciclos.push(
      cycle as unknown as (typeof this.database.api.ciclos)[number],
    );
  }
}
