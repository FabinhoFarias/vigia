import assert from "node:assert/strict";
import { test } from "node:test";
import type { SanitationRepository } from "../../../modules/gestao/application/sanitation-repository";

export function sanitationRepositoryContract(
  factory: () => SanitationRepository,
) {
  test("sanitation repository scopes occurrences by municipality", async () => {
    const repository = factory();
    const rows = await repository.listOccurrences("lagoa-de-itaenga");
    assert.ok(rows.every((row) => row.municipalityId === "lagoa-de-itaenga"));
    assert.equal(
      (await repository.listOccurrences("recife")).some((row) =>
        rows.some((candidate) => candidate.id === row.id),
      ),
      false,
    );
    const open = rows.find((row) => row.status === "ABERTO");
    assert.ok(open);
    assert.equal(
      (
        await repository.updateStatus(
          "lagoa-de-itaenga",
          open.id,
          "EM_TRATATIVA",
          "u-4",
        )
      )?.status,
      "EM_TRATATIVA",
    );
    assert.equal(
      (
        await repository.updateStatus(
          "lagoa-de-itaenga",
          open.id,
          "RESOLVIDO",
          "u-4",
        )
      )?.status,
      "RESOLVIDO",
    );
  });
}
