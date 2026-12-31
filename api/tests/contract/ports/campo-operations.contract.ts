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
    const saved = await storage.registerExternalReference(
      {
        municipalityId: "lagoa-de-itaenga",
        visitId: visit.record.id,
        storageKey: "arquivo-externo-1",
        mimeType: "image/png",
        checksumSha256: "a".repeat(64),
      },
      "actor-id",
    );
    assert.equal(await storage.getReference("recife", saved.storageKey), null);
    await storage.revokeReference("recife", saved.storageKey);
    assert.deepEqual(
      await storage.getReference(saved.municipalityId, saved.storageKey),
      saved,
    );
    await storage.revokeReference(saved.municipalityId, saved.storageKey);
    assert.equal(
      await storage.getReference(saved.municipalityId, saved.storageKey),
      null,
    );
  });
}
