import type {
  AttachmentStoragePort,
  ExternalAttachmentReference,
} from "../../application/attachment-storage-port";
import { PersistenceError } from "../../../../core/domain/persistence-error";

/** Implementação de referências para demonstração e testes. */
export class InMemoryAttachmentStorageAdapter implements AttachmentStoragePort {
  private readonly references = new Map<string, ExternalAttachmentReference>();

  private key(municipalityId: string, storageKey: string) {
    return JSON.stringify([municipalityId, storageKey]);
  }

  async registerExternalReference(input: ExternalAttachmentReference) {
    const key = this.key(input.municipalityId, input.storageKey);
    if (this.references.has(key))
      throw new PersistenceError(
        "A referência já está cadastrada.",
        "PERSISTENCE_UNIQUE_CONFLICT",
        409,
      );
    this.references.set(key, { ...input });
    return { ...input };
  }

  async getReference(municipalityId: string, storageKey: string) {
    const reference = this.references.get(this.key(municipalityId, storageKey));
    return reference ? { ...reference } : null;
  }

  async revokeReference(municipalityId: string, storageKey: string) {
    this.references.delete(this.key(municipalityId, storageKey));
  }
}
