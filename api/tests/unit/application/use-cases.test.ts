import assert from "node:assert/strict";
import { test } from "node:test";
import { GetPropertyUseCase } from "../../../backend/application/use-cases/get-property";
import { ListPropertiesUseCase } from "../../../backend/application/use-cases/list-properties";
import { MunicipalAccessPolicy } from "../../../backend/application/use-cases/municipal-access-policy";
import { ResolveReportPeriodUseCase } from "../../../backend/application/use-cases/resolve-report-period";

test("casos de uso de imóvel delegam à porta injetada e propagam o tenant", async () => {
  const observed: string[] = [];
  const repository = {
    findById: async (id: string, municipalityId: string) => {
      observed.push(`get:${id}:${municipalityId}`);
      return null;
    },
    list: async ({ municipalityId }: { municipalityId: string }) => {
      observed.push(`list:${municipalityId}`);
      return [];
    },
  };
  await new GetPropertyUseCase(repository).execute(
    "property-1",
    "prefeitura-a",
  );
  await new ListPropertiesUseCase(repository).execute({
    municipalityId: "prefeitura-b",
  });
  assert.deepEqual(observed, [
    "get:property-1:prefeitura-a",
    "list:prefeitura-b",
  ]);
});

test("política de escopo barra prefeitura, secretaria e unidade divergentes", () => {
  const policy = new MunicipalAccessPolicy((unitId) =>
    unitId === "unit-a" ? "secretaria-a" : undefined,
  );
  const principal = {
    id: "gestor-a",
    role: "GESTOR",
    municipalityId: "prefeitura-a",
    secretariaIds: ["secretaria-a"],
    unidadeIds: ["unit-a"],
  };
  assert.equal(
    policy.allowsResource(principal, {
      municipalityId: "prefeitura-a",
      secretariaId: "secretaria-a",
      unidadeId: "unit-a",
    }),
    true,
  );
  assert.equal(
    policy.allowsResource(principal, {
      municipalityId: "prefeitura-b",
      secretariaId: "secretaria-a",
      unidadeId: "unit-a",
    }),
    false,
  );
  assert.equal(
    policy.allowsResource(principal, {
      municipalityId: "prefeitura-a",
      secretariaId: "secretaria-b",
      unidadeId: "unit-a",
    }),
    false,
  );
});

test("resolução de período consulta ciclos do tenant solicitado", () => {
  const useCase = new ResolveReportPeriodUseCase();
  const cycles = [
    {
      id: "ciclo-2026-6",
      municipalityId: "prefeitura-a",
      inicio: "2026-11-01",
      fim: "2026-12-31",
    },
    {
      id: "outro-ciclo-2026-6",
      municipalityId: "prefeitura-b",
      inicio: "2026-11-01",
      fim: "2026-12-31",
    },
  ];
  const found = useCase.execute({
    period: "CICLO",
    reference: "6/2026",
    municipalityId: "prefeitura-a",
    cycles,
  });
  assert.deepEqual(found, {
    report: "CICLO",
    query: { cicloId: "ciclo-2026-6" },
  });
  const missing = useCase.execute({
    period: "CICLO",
    reference: "6/2026",
    municipalityId: "prefeitura-c",
    cycles,
  });
  assert.equal("status" in missing ? missing.status : 200, 404);
});
