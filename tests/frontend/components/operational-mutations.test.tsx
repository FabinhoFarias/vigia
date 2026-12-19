import assert from "node:assert/strict";
import { describe, test } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { InventoryWorkspace } from "@/components/gestao/inventory-workspace";
import { SanitationWorkspace } from "@/components/gestao/sanitation-workspace";

describe("formulários de mutação operacional", () => {
  test("estoque apresenta a movimentação real com tipos suportados pela API", () => {
    const markup = renderToStaticMarkup(
      React.createElement(InventoryWorkspace, {
        apiData: {
          stock: [
            {
              id: "produto-1",
              nome: "Larvicida",
              unidade: "frasco",
              saldo: 12,
              minimo: 2,
            },
          ],
          movements: [],
          consumption: [],
        },
        recordMovement: async () => ({
          ok: true,
          stock: [],
          movements: [],
          consumption: [],
          movement: {},
        }),
      }),
    );

    assert.match(markup, /Registrar movimentação/);
    assert.match(markup, /value="ENTRADA"/);
    assert.match(markup, /value="SAIDA"/);
    assert.match(markup, /value="AJUSTE"/);
    assert.match(markup, /Histórico de movimentações/);
  });

  test("saneamento coleta território e dados exigidos para criar ocorrência", () => {
    const markup = renderToStaticMarkup(
      React.createElement(SanitationWorkspace, {
        apiData: [],
        territories: [{ id: "territorio-1", nome: "Centro" }],
        createOccurrence: async () => ({ ok: true, data: [] }),
      }),
    );

    assert.match(markup, /Nova ocorrência ambiental/);
    assert.match(markup, /name="territorioId"/);
    assert.match(markup, /name="responsavel"/);
    assert.match(markup, /name="prazo"/);
    assert.match(markup, /Registrar ocorrência/);
  });
});
