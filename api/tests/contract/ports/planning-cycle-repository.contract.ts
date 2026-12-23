import assert from "node:assert/strict";
import { test } from "node:test";
import type { PlanningCycleRepository } from "../../../modules/gestao/application/planning-cycle-repository";

export function planningCycleRepositoryContract(
  factory: () => PlanningCycleRepository,
) {
  test("planning repository scopes cycles by municipality", async () => {
    const repository = factory();
    const cycles = await repository.listCycles("lagoa-de-itaenga");
    assert.ok(cycles.length > 0);
    assert.ok(
      cycles.every((cycle) => cycle.municipalityId === "lagoa-de-itaenga"),
    );
    await assert.rejects(
      repository.findCycle("recife", cycles[0]!.id),
      (error) =>
        error instanceof Error &&
        "code" in error &&
        error.code === "PERSISTENCE_TENANT_MISMATCH",
    );
    const created = await repository.createCycle("lagoa-de-itaenga", "u-4", {
      nome: "Contrato 2035",
      inicio: "2035-01-01",
      fim: "2035-02-28",
      modalidades: ["LI"],
    });
    assert.ok(await repository.findCycle("lagoa-de-itaenga", created.id));
    await assert.rejects(
      repository.findCycle("recife", created.id),
      (error) =>
        error instanceof Error &&
        "code" in error &&
        error.code === "PERSISTENCE_TENANT_MISMATCH",
    );
    assert.ok(
      await repository.updateCycle("lagoa-de-itaenga", created.id, {
        nome: "Contrato 2035 atualizado",
      }),
    );
    assert.ok(await repository.publishCycle("lagoa-de-itaenga", created.id));
    const action = await repository.addCycleAction(
      "lagoa-de-itaenga",
      created.id,
      "u-4",
      { titulo: "Ação de contrato", tipo: "OPERACIONAL" },
    );
    assert.ok(
      (await repository.listCycleActions("lagoa-de-itaenga", created.id)).some(
        (item) => item.id === action.id,
      ),
    );
  });
}
