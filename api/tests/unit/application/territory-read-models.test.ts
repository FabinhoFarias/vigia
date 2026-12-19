import assert from "node:assert/strict";
import { test } from "node:test";
import { TerritoryReadModels } from "../../../modules/territorios/application/territory-read-models";

test("prioritization read model calculates pending properties from matching visits", () => {
  const readModels = new TerritoryReadModels({
    properties: {
      list: { execute: async () => [] },
      get: { execute: async () => null },
    },
    territories: async () => [],
  });
  const result = readModels.prioritization({
    municipalityId: "municipio-1",
    territories: [
      {
        id: "territorio-1",
        municipalityId: "municipio-1",
        nome: "Centro",
        zona: "Urbana",
        suspectedCases: 4,
        vectorFoci: 2,
      },
      {
        id: "territorio-2",
        municipalityId: "municipio-1",
        nome: "Rural",
        zona: "Rural",
        suspectedCases: 1,
      },
    ],
    properties: [
      { id: "imovel-1", neighborhood: "Centro" },
      { id: "imovel-2", neighborhood: "Centro" },
      { id: "imovel-3", neighborhood: "Rural" },
    ] as never,
    visits: [
      { id: "visita-1", imovelId: "imovel-1", acesso: "REALIZADO" },
      { id: "visita-1-repetida", imovelId: "imovel-1", acesso: "REALIZADO" },
      { id: "visita-2", imovelId: "imovel-fora" },
    ],
  });

  assert.deepEqual(result, [
    {
      id: "territorio-1",
      municipalityId: "municipio-1",
      nome: "Centro",
      distrito: "Área Urbana",
      notificacoesRecentes: 4,
      notificacoesAnteriores: 0,
      focosInformados: 2,
      imoveisPendentes: 1,
      imoveisTotal: 2,
      origem: "MOCK_API",
    },
    {
      id: "territorio-2",
      municipalityId: "municipio-1",
      nome: "Rural",
      distrito: "Área Rural",
      notificacoesRecentes: 1,
      notificacoesAnteriores: 0,
      focosInformados: 0,
      imoveisPendentes: 1,
      imoveisTotal: 1,
      origem: "MOCK_API",
    },
  ]);
});
