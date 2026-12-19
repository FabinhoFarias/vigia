import assert from "node:assert/strict";
import { describe, test } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ManualEntryForm } from "@/components/digitacao/manual-entry-form";
import { TerritoryReview } from "@/components/gestao/territory-review";
import { OccurrencePanel } from "@/components/visitas/property-operation/occurrence-panel";
import { AttachmentPanel } from "@/components/visitas/property-operation/attachment-panel";
import { SyncPanel } from "@/components/visitas/property-operation/sync-panel";

describe("telas de mutações operacionais conectadas", () => {
  test("ficha manual exige ACE, imóvel, ciclo e expõe envio real", () => {
    const markup = renderToStaticMarkup(
      React.createElement(ManualEntryForm, {
        onSave: async () => ({ ok: true }),
        properties: [{ id: "property-1", logradouro: "Rua A", numero: "10" }],
        aces: [{ id: "ace-1", nome: "Agente" }],
        cycles: [{ id: "cycle-1", nome: "Ciclo" }],
      }),
    );
    assert.match(markup, /name="aceId"/);
    assert.match(markup, /name="cycleId"/);
    assert.match(markup, /Salvar transcrição da ficha/);
  });

  test("atribuição recebe action de persistência e identifica o ciclo", () => {
    const markup = renderToStaticMarkup(
      React.createElement(TerritoryReview, {
        initialItems: [],
        aces: [{ id: "ace-1", name: "Agente" }],
        blocks: [
          {
            id: "quarteirao-1",
            number: 1,
            neighborhood: "Centro",
            territoryId: "territory-1",
            zone: "Urbana",
            properties: 1,
          },
        ],
        initialAssignments: {},
        cycleId: "ciclo-2026-6",
        saveAssignment: async () => ({ ok: true }),
      }),
    );
    assert.match(markup, /Selecionar ACE do quarteirão 1/);
    assert.match(markup, /Sem atribuição/);
  });

  test("operações da visita deixam de anunciar simulação e explicam requisitos", () => {
    const occurrence = renderToStaticMarkup(
      React.createElement(OccurrencePanel, {}),
    );
    const attachment = renderToStaticMarkup(
      React.createElement(AttachmentPanel, { propertyId: "property-1" }),
    );
    const sync = renderToStaticMarkup(
      React.createElement(SyncPanel, { status: "PENDENTE" }),
    );
    assert.match(occurrence, /Adicionar ocorrência/);
    assert.doesNotMatch(occurrence, /fictícia adicionada/);
    assert.match(attachment, /type="file"/);
    assert.match(attachment, /conteúdo da imagem não é enviado/);
    assert.match(sync, /Sincronizar ficha/);
    assert.doesNotMatch(sync, /Simular estado da transmissão/);
  });
});
