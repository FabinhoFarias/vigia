export interface StoreAttachmentInput {
  municipalityId: string;
  visitId: string;
  fileName: string;
  mimeType: string;
  sizeBytes?: number;
  contentBase64?: string;
  checksumSha256?: string;
}

export interface StoredAttachment {
  storageKey: string;
  url: string;
  sizeBytes: number;
}

/** Tenant-scoped storage boundary; implementations may later use private S3. */
export interface AttachmentStoragePort {
  store(input: StoreAttachmentInput): Promise<StoredAttachment>;
  resolveUrl(
    municipalityId: string,
    storageKey: string,
  ): Promise<string | null>;
  remove(municipalityId: string, storageKey: string): Promise<void>;
}
