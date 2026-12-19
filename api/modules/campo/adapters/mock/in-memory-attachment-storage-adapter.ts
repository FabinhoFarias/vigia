import { createHash, randomUUID } from "node:crypto";
import type {
  AttachmentStoragePort,
  StoreAttachmentInput,
  StoredAttachment,
} from "../../application/attachment-storage-port";

interface StoredObject extends StoredAttachment {
  municipalityId: string;
  visitId: string;
  fileName: string;
  mimeType: string;
  content?: Buffer;
  checksumSha256?: string;
}

/** Volatile demo adapter. Object keys are opaque and every lookup is tenant-scoped. */
export class InMemoryAttachmentStorageAdapter implements AttachmentStoragePort {
  private readonly objects = new Map<string, StoredObject>();

  async store(input: StoreAttachmentInput): Promise<StoredAttachment> {
    const storageKey = randomUUID();
    const content = input.contentBase64
      ? Buffer.from(input.contentBase64, "base64")
      : undefined;
    if (
      input.contentBase64 &&
      content?.toString("base64") !== input.contentBase64
    )
      throw new Error("Conteúdo do anexo em Base64 inválido.");
    const sizeBytes = content?.byteLength ?? input.sizeBytes ?? 0;
    const checksumSha256 = content
      ? createHash("sha256").update(content).digest("hex")
      : input.checksumSha256;
    if (
      content &&
      input.checksumSha256 &&
      input.checksumSha256.toLowerCase() !== checksumSha256
    )
      throw new Error(
        "O checksum informado não corresponde ao conteúdo do anexo.",
      );
    const stored: StoredObject = {
      storageKey,
      municipalityId: input.municipalityId,
      visitId: input.visitId,
      fileName: input.fileName,
      mimeType: input.mimeType,
      sizeBytes,
      url: `memory://vigia/${storageKey}`,
      ...(content ? { content } : {}),
      ...(checksumSha256 ? { checksumSha256 } : {}),
    };
    this.objects.set(storageKey, stored);
    return { storageKey, url: stored.url, sizeBytes };
  }

  async resolveUrl(municipalityId: string, storageKey: string) {
    const object = this.objects.get(storageKey);
    return object?.municipalityId === municipalityId ? object.url : null;
  }

  async remove(municipalityId: string, storageKey: string) {
    if (this.objects.get(storageKey)?.municipalityId === municipalityId)
      this.objects.delete(storageKey);
  }
}
