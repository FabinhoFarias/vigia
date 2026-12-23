import type { OrganizationDirectoryPort } from "../../application/ports/organization-directory-port";
import type { MunicipalUserRecord } from "../../domain/identity/municipal-user";
import {
  UserAccount,
  type UserAccountRecord,
  type UserRole,
} from "../../domain/identity/user-account";
import type { InMemoryMockDatabase } from "../../../database/mock/create-mock-database";
import { requireMunicipalityScope } from "../../../database/mock/relational-memory-database";

export class RelationalMockOrganizationDirectory
  implements OrganizationDirectoryPort
{
  constructor(private readonly database: InMemoryMockDatabase) {}

  async listUsers(municipalityId: string): Promise<MunicipalUserRecord[]> {
    requireMunicipalityScope(municipalityId);
    return this.database.api.usuarios
      .filter((user) => user.municipalityId === municipalityId)
      .map((user) => {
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

  async findUserById(municipalityId: string, userId: string) {
    return (
      (await this.listUsers(municipalityId)).find(
        (user) => user.id === userId,
      ) ?? null
    );
  }

  async getOrganization(municipalityId: string) {
    requireMunicipalityScope(municipalityId);
    return (
      this.database.organizations.find(
        (organization) => organization.municipalityId === municipalityId,
      ) ?? null
    );
  }

  async secretaryForUnit(municipalityId: string, unitId: string) {
    const organization = await this.getOrganization(municipalityId);
    return organization?.unidades.find((unit) => unit.id === unitId)
      ?.secretariaId;
  }

  async unitScopeForTerritory(municipalityId: string, zone?: string) {
    const rural = zone?.toLocaleLowerCase("pt-BR") === "rural";
    const organization = await this.getOrganization(municipalityId);
    return (
      organization?.unidades.find((unit) =>
        rural ? unit.id.includes("rural") : unit.id.includes("urbana"),
      )?.id ?? null
    );
  }
}
