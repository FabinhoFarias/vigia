import assert from "node:assert/strict";
import { test } from "node:test";
import { GetPropertyUseCase } from "../../../backend/application/use-cases/get-property";
import { ListPropertiesUseCase } from "../../../backend/application/use-cases/list-properties";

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
