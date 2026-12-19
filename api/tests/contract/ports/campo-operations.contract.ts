import assert from "node:assert/strict";
import { test } from "node:test";
import type { AceOperationsRepository } from "../../../modules/campo/application/ace-operations-repository";
import type { SyncOperationRepository } from "../../../modules/campo/application/sync-operation-repository";
import type { AttachmentStoragePort } from "../../../modules/campo/application/attachment-storage-port";

export function campoOperationsContract(
  factory: () => {
    ace: AceOperationsRepository;
    sync: SyncOperationRepository;
    storage: AttachmentStoragePort;
  },
) {
  test("campo operations and storage enforce tenant scope", async () => {
    const { ace, sync, storage } = factory();
    assert.equal(
      await ace.visit("visita-contrato-inexistente", "recife"),
      null,
    );
    assert.equal(
      (
        await ace.visits({
          municipalityId: "recife",
          propertyId: "missing-property",
        })
      ).length,
      0,
    );
    const input = {
      imovelId: "property-1",
      cicloId: "ciclo-2026-6",
      acesso: "REALIZADO" as const,
      dataAtividade: "2026-11-23",
    };
    const visit = await ace.createVisit(
      input,
      "u-4",
      "lagoa-de-itaenga",
      "contract-visit-uuid",
    );
    const replay = await ace.createVisit(
      input,
      "u-4",
      "lagoa-de-itaenga",
      "contract-visit-uuid",
    );
    assert.equal(visit.outcome, "created");
    assert.equal(replay.outcome, "replayed");
    const occurrence = await ace.createOccurrence(
      visit.record.id,
      { tipo: "RISCO", descricao: "Risco contratual" },
      "lagoa-de-itaenga",
    );
    assert.ok(occurrence?.id);
    const returnRecord = await ace.createReturn(
      {
        imovelId: "property-1",
        cicloId: "ciclo-2026-6",
        motivo: "RETORNO",
        visitaId: visit.record.id,
      },
      "u-4",
      "lagoa-de-itaenga",
    );
    assert.ok(returnRecord.id);
    const assignment = await ace.upsertAssignment(
      { quarteiraoId: "quarteirao-1", aceId: "u-4", cicloId: "ciclo-2026-6" },
      "lagoa-de-itaenga",
    );
    assert.equal(assignment.cicloId, "ciclo-2026-6");
    const syncInput = {
      userId: "u-4",
      entidade: "VISITA",
      registroId: visit.record.id,
      cicloId: "ciclo-2026-6",
    };
    assert.equal(
      (
        await sync.synchronize(
          "contract-sync-uuid",
          syncInput,
          "lagoa-de-itaenga",
        )
      ).outcome,
      "created",
    );
    assert.equal(
      (
        await sync.synchronize(
          "contract-sync-uuid",
          syncInput,
          "lagoa-de-itaenga",
        )
      ).outcome,
      "replayed",
    );
    assert.equal(await sync.findByOperationUuid("missing", "recife"), null);
    const saved = await storage.store({
      municipalityId: "lagoa-de-itaenga",
      visitId: visit.record.id,
      fileName: "evidencia.png",
      mimeType: "image/png",
      sizeBytes: 12,
    });
    assert.equal(await storage.resolveUrl("recife", saved.storageKey), null);
    assert.equal(
      await storage.resolveUrl("lagoa-de-itaenga", saved.storageKey),
      saved.url,
    );
    await storage.remove("recife", saved.storageKey);
    assert.equal(
      await storage.resolveUrl("lagoa-de-itaenga", saved.storageKey),
      saved.url,
    );
    await storage.remove("lagoa-de-itaenga", saved.storageKey);
    assert.equal(
      await storage.resolveUrl("lagoa-de-itaenga", saved.storageKey),
      null,
    );
    const content = Buffer.from("ace-photo");
    const checksumSha256 = (await import("node:crypto"))
      .createHash("sha256")
      .update(content)
      .digest("hex");
    const storedContent = await storage.store({
      municipalityId: "lagoa-de-itaenga",
      visitId: visit.record.id,
      fileName: "photo.jpg",
      mimeType: "image/jpeg",
      contentBase64: content.toString("base64"),
      checksumSha256,
    });
    assert.equal(storedContent.sizeBytes, content.byteLength);
    await assert.rejects(
      storage.store({
        municipalityId: "lagoa-de-itaenga",
        visitId: visit.record.id,
        fileName: "bad.jpg",
        mimeType: "image/jpeg",
        contentBase64: content.toString("base64"),
        checksumSha256: "0".repeat(64),
      }),
    );
  });
}
