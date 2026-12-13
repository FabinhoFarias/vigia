import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { GetOperationalReportSnapshotUseCase } from "@/api/backend/application/use-cases/get-operational-report-snapshot";
import { InMemoryOperationalReportRepository } from "@/api/database/mock/repositories/in-memory-operational-report-repository";
import { MockOperationalReportRepository } from "@/api/database/mock/repositories/mock-operational-report-repository";
import { MockPropertyRepository } from "@/api/database/mock/repositories/mock-property-repository";
import { InMemoryAceOperationsRepository } from "@/api/backend/adapters/outbound/mock/mock-ace-operations-repository";
import { createMockDatabase } from "@/api/database/mock/create-mock-database";

describe("caso de uso de snapshot de relatórios", () => {
  test("mantém o mesmo resultado com o repositório mockado e o adaptador em memória", async () => {
    const municipalityId = "lagoa-de-itaenga";
    const cycleId = "ciclo-2026-6";
    const database = createMockDatabase();
    const mockRepository = new MockOperationalReportRepository(
      new MockPropertyRepository(database),
      new InMemoryAceOperationsRepository(),
    );
    const fixture = await mockRepository.snapshot({ municipalityId });
    const inMemoryRepository = new InMemoryOperationalReportRepository(fixture);
    const mockCase = new GetOperationalReportSnapshotUseCase(mockRepository);
    const inMemoryCase = new GetOperationalReportSnapshotUseCase(
      inMemoryRepository,
    );

    const fromMock = await mockCase.execute(municipalityId, cycleId);
    const fromMemory = await inMemoryCase.execute(municipalityId, cycleId);

    assert.deepEqual(fromMemory, fromMock);
    assert.ok(fromMock.properties.length > 0);
    assert.ok(fromMock.visits.length > 0);
    assert.ok(
      fromMock.properties.every(
        (property) => property.municipalityId === municipalityId,
      ),
    );
    assert.ok(
      fromMock.visits.every(
        (visit) =>
          visit.municipalityId === municipalityId && visit.cicloId === cycleId,
      ),
    );

    assert.deepEqual(await inMemoryCase.execute("tenant-inexistente"), {
      properties: [],
      visits: [],
      returns: [],
    });
  });
});
