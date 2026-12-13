import type { MunicipalCatalogRepository } from "../../application/municipal-catalog-repository";
type CycleRecord = {
  id: string;
  municipalityId: string;
  nome: string;
  inicio: string;
  fim: string;
  atividades: string[];
  status: string;
  [key: string]: unknown;
};
type MapBoundsRecord = {
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
};
import type { MunicipalityOrganizationRecord } from "../../../../core/domain/organization/organization";
import type { MunicipalUserRecord } from "../../../../core/domain/identity/municipal-user";
import {
  UserAccount,
  type UserAccountRecord,
  type UserRole,
} from "../../../../core/domain/identity/user-account";
import type { StockProductRecord } from "../../domain/operational-stock-product";
type SampleRecord = {
  id: string;
  municipalityId: string;
  imovelId: string;
  status: string;
  resultado: unknown;
  [key: string]: unknown;
};
type TerritoryRecord = {
  id: string;
  municipalityId: string;
  nome: string;
  zona?: string;
  [key: string]: unknown;
};
type MunicipalAgentLocationEvent = {
  municipalityId: string;
  agentId: string;
  latitude: number;
  longitude: number;
  timestamp: string;
  kind: "posicao" | "foco";
};
import type { InMemoryMockDatabase } from "../../../../database/mock/create-mock-database";
import type { RelationalRow } from "../../../../database/mock/relational-memory-database";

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
  private cyclesCache: { revision: number; records: CycleRecord[] } | null =
    null;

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
    const revision = this.database.relational.revision;
    if (this.cyclesCache?.revision === revision)
      return this.cyclesCache.records;
    const records = this.database.organizations.flatMap((organization) =>
      this.database.relational
        .findMany("ciclo", organization.municipalityId)
        .map((row) => ({
          id: row.id,
          municipalityId: row.prefeitura_id,
          nome: String(row.nome ?? ""),
          inicio: String(row.periodo_inicio ?? ""),
          fim: String(row.periodo_fim ?? ""),
          atividades: Array.isArray(row.atividades)
            ? (row.atividades as string[])
            : [],
          status: String(row.status ?? "PLANEJADO"),
        })),
    );
    this.cyclesCache = { revision, records };
    return records;
  }
  samples() {
    return this.database.organizations.flatMap((organization) =>
      this.database.relational
        .findMany("amostra", organization.municipalityId)
        .map((row) => {
          const visit = this.database.relational.findById<RelationalRow>(
            "visita",
            String(row.visita_id),
            row.prefeitura_id,
          );
          const results = this.database.relational
            .findMany<RelationalRow>("resultado_analise", row.prefeitura_id, {
              amostra_id: row.id,
            })
            .sort((a, b) => Number(b.versao) - Number(a.versao));
          return {
            id: row.id,
            municipalityId: row.prefeitura_id,
            imovelId: String(
              row.imovelId ?? visit?.imovelId ?? visit?.imovel_id ?? "",
            ),
            visitaId: row.visita_id,
            status: String(row.status ?? row.estado ?? "PENDENTE"),
            resultado: results[0]?.conclusao ?? row.resultado ?? null,
            resultadoDetalhe: results[0] ?? null,
            recipienteId: row.recipiente_id,
          };
        }),
    );
  }
  stock() {
    return this.database.organizations.flatMap((organization) =>
      this.database.relational
        .findMany("produto_insumo", organization.municipalityId)
        .map((row) => ({
          id: row.id,
          municipalityId: row.prefeitura_id,
          secretariaId: (row.secretariaId ?? row.secretaria_id) as
            | string
            | undefined,
          unidadeId: (row.unidadeId ?? row.unidade_responsavel_id) as
            | string
            | undefined,
          nome: String(row.nome ?? ""),
          categoria: String(row.categoria ?? ""),
          saldo: Number(row.saldo ?? 0),
          unidade: String(row.unidade ?? ""),
          minimo: Number(row.minimo ?? row.estoque_minimo ?? 0),
          consumo: Number(row.consumo ?? 0),
          lote: String(row.lote ?? ""),
          validade: String(row.validade ?? ""),
        })),
    );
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
    this.database.relational.insert("ciclo", cycle.municipalityId, {
      id: cycle.id,
      prefeitura_id: cycle.municipalityId,
      nome: cycle.nome,
      periodo_inicio: cycle.inicio,
      periodo_fim: cycle.fim,
      atividades: cycle.atividades,
      status: cycle.status,
    });
  }
}
