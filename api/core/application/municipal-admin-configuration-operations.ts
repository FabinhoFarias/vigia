import type { ResidentPrivacyOperations } from "./resident-privacy-operations";
import type { TransactionPort } from "./transaction-port";
import type { MunicipalResidentPrivacyConfiguration } from "../domain/privacy/resident-privacy-policy";
import { PersistenceError } from "../domain/persistence-error";
import type {
  MunicipalAdminConfigurationWriteModel,
  MunicipalAdminConfigurationWriter,
} from "./ports/municipal-admin-configuration-reader";

export type UpdateMunicipalAdminConfigurationInput =
  MunicipalAdminConfigurationWriteModel & {
    residentPrivacy?: MunicipalResidentPrivacyConfiguration;
  };

/** Coordena a gravação municipal e a política de privacidade na mesma transação RLS. */
export class MunicipalAdminConfigurationOperations {
  constructor(
    private readonly writer: MunicipalAdminConfigurationWriter,
    private readonly residentPrivacy: ResidentPrivacyOperations,
    private readonly transactions: TransactionPort,
  ) {}

  async update(
    municipalityId: string,
    actor: { id: string; isPlatformAdmin: boolean },
    input: UpdateMunicipalAdminConfigurationInput,
  ): Promise<void> {
    if (!municipalityId.trim() || !actor.id.trim())
      throw new PersistenceError(
        "O escopo municipal e o administrador são obrigatórios.",
        "PERSISTENCE_TENANT_REQUIRED",
        400,
      );

    await this.transactions.executeForTenant(municipalityId, async () => {
      const { residentPrivacy, ...configuration } = input;
      await this.writer.save(municipalityId, actor, configuration);
      if (residentPrivacy) {
        const updated = await this.residentPrivacy.updateConfiguration(
          municipalityId,
          residentPrivacy,
          actor.id,
        );
        if (!updated)
          throw new PersistenceError(
            "A prefeitura não foi encontrada.",
            "PERSISTENCE_NOT_FOUND",
            404,
          );
      }
    });
  }
}
