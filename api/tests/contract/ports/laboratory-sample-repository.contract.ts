import assert from "node:assert/strict";
import { test } from "node:test";
import type { LaboratorySampleRepository } from "../../../modules/laboratorio/application/sample-repository";

export function laboratorySampleRepositoryContract(
  factory: () => LaboratorySampleRepository,
) {
  test("laboratory repository scopes sample reads by municipality", async () => {
    const repository = factory();
    const samples = await repository.list("lagoa-de-itaenga");
    assert.ok(samples.length > 0);
    assert.ok(
      samples.every((sample) => sample.municipalityId === "lagoa-de-itaenga"),
    );
    await assert.rejects(
      repository.get("recife", samples[0]!.id),
      (error) =>
        error instanceof Error &&
        "code" in error &&
        error.code === "PERSISTENCE_TENANT_MISMATCH",
    );
    const values = {
      codigo: "CONTRACT-SAMPLE-1",
      imovelId: "property-1",
      coletadaEm: "2026-11-23",
    };
    const created = await repository.createExternalSample(
      "lagoa-de-itaenga",
      "u-4",
      undefined,
      "contract-sample-uuid",
      values,
    );
    const replay = await repository.createExternalSample(
      "lagoa-de-itaenga",
      "u-4",
      undefined,
      "contract-sample-uuid",
      values,
    );
    const conflict = await repository.createExternalSample(
      "lagoa-de-itaenga",
      "u-4",
      undefined,
      "contract-sample-uuid",
      { ...values, codigo: "CONTRACT-SAMPLE-2" },
    );
    assert.equal(created.outcome, "created");
    assert.equal(replay.outcome, "replayed");
    assert.equal(conflict.outcome, "conflict");
    const sampleId = created.record.id;
    assert.ok(
      await repository.receiveSample("lagoa-de-itaenga", sampleId, "u-4", {}),
    );
    assert.ok(
      await repository.startAnalysis("lagoa-de-itaenga", sampleId, "u-4"),
    );
    assert.ok(
      await repository.completeAnalysis("lagoa-de-itaenga", sampleId, "u-4", {
        resultado: "NEGATIVO",
      }),
    );
  });
}
