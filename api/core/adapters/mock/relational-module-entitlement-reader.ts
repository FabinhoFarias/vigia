import type { ModuleEntitlementReader } from "../../application/module-entitlement-guard";
import type { PlatformModuleCode } from "../../domain/module-entitlement";
import type { InMemoryMockDatabase } from "../../../database/mock/create-mock-database";
import { PersistenceConstraintError } from "../../../database/mock/relational-memory-database";

type EntitlementRow = Record<string, unknown> & {
  id: string;
  prefeitura_id: string;
};

/** Adaptador demo que consulta exclusivamente a tabela prefeitura_modulo. */
export class RelationalMockModuleEntitlementReader
  implements ModuleEntitlementReader
{
  constructor(private readonly database: InMemoryMockDatabase) {}

  async isLicensed(
    municipalityId: string,
    moduleCode: PlatformModuleCode,
  ): Promise<boolean> {
    const rows = this.database.relational.findMany<EntitlementRow>(
      "prefeitura_modulo",
      municipalityId,
      { modulo_codigo: moduleCode },
    );
    if (rows.length > 1)
      throw new PersistenceConstraintError(
        "Há mais de uma licença para o módulo nesta prefeitura.",
        "PERSISTENCE_UNIQUE_CONFLICT",
        409,
      );
    const row = rows[0];
    return row?.ativo === true && row.modo_integracao !== "DESABILITADO";
  }

  async platformIdForMunicipality(
    municipalityId: string,
  ): Promise<string | null> {
    const row = this.database.relational.findById<EntitlementRow>(
      "prefeitura",
      municipalityId,
      municipalityId,
    );
    return typeof row?.plataforma_id === "string" ? row.plataforma_id : null;
  }
}
