/** Cadastro de metadados de um arquivo mantido por outro sistema. */
export interface ExternalAttachmentReference {
  municipalityId: string;
  visitId: string;
  storageKey: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  checksumSha256?: string;
}

export interface AttachmentStoragePort {
  registerExternalReference(
    input: ExternalAttachmentReference,
    actorId: string,
  ): Promise<ExternalAttachmentReference>;
  getReference(
    municipalityId: string,
    storageKey: string,
  ): Promise<ExternalAttachmentReference | null>;
  revokeReference(municipalityId: string, storageKey: string): Promise<void>;
}
