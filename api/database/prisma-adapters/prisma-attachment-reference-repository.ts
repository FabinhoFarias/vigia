import { randomUUID } from "node:crypto";
import type {
  AttachmentStoragePort,
  ExternalAttachmentReference,
} from "../../modules/campo/application/attachment-storage-port";
import {
  resolveDatabasePrefeituraId,
  withPrismaTenant,
} from "../prisma/prisma-client";
import { prismaFindMany, prismaModel } from "../prisma/prisma-operations";
import { PrismaPersistenceError } from "../prisma/prisma-errors";

type Row = Record<string, unknown>;
function invalid(message: string): never {
  throw new PrismaPersistenceError(message, "PERSISTENCE_CHECK_CONFLICT", 409);
}
function text(row: Row, key: string): string {
  const value = row[key];
  if (typeof value !== "string" || !value.trim())
    return invalid(`O campo persistido ${key} está ausente ou inválido.`);
  return value;
}
function attachment(
  row: Row,
  municipalityId: string,
): ExternalAttachmentReference {
  const mimeType = text(row, "tipo_mime");
  if (
    mimeType !== "image/jpeg" &&
    mimeType !== "image/png" &&
    mimeType !== "image/webp"
  )
    return invalid("O tipo MIME persistido no anexo é inválido.");
  return {
    municipalityId,
    visitId: text(row, "visita_id"),
    storageKey: text(row, "object_key"),
    mimeType,
    ...(typeof row.checksum === "string"
      ? { checksumSha256: row.checksum }
      : {}),
  };
}

/** Persiste somente a referência e os metadados relacionais já previstos em Anexo. */
export class PrismaAttachmentReferenceRepository
  implements AttachmentStoragePort
{
  async registerExternalReference(
    input: ExternalAttachmentReference,
    actorId: string,
  ): Promise<ExternalAttachmentReference> {
    const prefeituraId = resolveDatabasePrefeituraId(input.municipalityId);
    return withPrismaTenant(input.municipalityId, async (client) => {
      const visit = (
        await prismaFindMany(client, "visita", {
          where: { prefeitura_id: prefeituraId, id: input.visitId },
          take: 1,
        })
      )[0];
      if (!visit)
        throw new PrismaPersistenceError(
          "A visita informada não existe nesta prefeitura.",
          "PERSISTENCE_FK_CONFLICT",
          409,
        );
      const links = await prismaFindMany(client, "vinculo_usuario", {
        where: {
          prefeitura_id: prefeituraId,
          usuario_id: actorId,
          status: "ATIVO",
        },
        take: 2,
      });
      if (links.length !== 1)
        throw new PrismaPersistenceError(
          "O ator não possui vínculo ativo único nesta prefeitura.",
          "PERSISTENCE_TENANT_MISMATCH",
          409,
        );
      const existing = await prismaFindMany(client, "anexo", {
        where: { prefeitura_id: prefeituraId, object_key: input.storageKey },
        take: 2,
      });
      if (existing.length)
        throw new PrismaPersistenceError(
          "A referência externa já está cadastrada nesta prefeitura.",
          "PERSISTENCE_UNIQUE_CONFLICT",
          409,
        );
      await prismaModel(client, "anexo").create({
        id: randomUUID(),
        prefeitura_id: prefeituraId,
        visita_id: input.visitId,
        object_key: input.storageKey,
        checksum: input.checksumSha256 ?? null,
        tipo_mime: input.mimeType,
        autor_id: String(links[0]!.id),
        origem: "REFERENCIA_EXTERNA",
        finalidade: null,
        ocorrencia_id: null,
        estado_envio: null,
        original_id: null,
      });
      return { ...input };
    });
  }

  async getReference(
    municipalityId: string,
    storageKey: string,
  ): Promise<ExternalAttachmentReference | null> {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      const rows = await prismaFindMany(client, "anexo", {
        where: { prefeitura_id: prefeituraId, object_key: storageKey },
        take: 2,
      });
      if (rows.length > 1)
        return invalid("A referência externa não é única nesta prefeitura.");
      return rows[0] ? attachment(rows[0], municipalityId) : null;
    });
  }

  async revokeReference(
    municipalityId: string,
    storageKey: string,
  ): Promise<void> {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    await withPrismaTenant(municipalityId, async (client) => {
      await prismaModel(client, "anexo")
        .where({ prefeitura_id: prefeituraId, object_key: storageKey })
        .deleteAndCount();
    });
  }
}
