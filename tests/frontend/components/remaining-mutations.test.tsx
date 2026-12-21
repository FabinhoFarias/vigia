import assert from "node:assert/strict";
import { describe, test } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ManualEntryForm } from "@/components/digitacao/manual-entry-form";
import { ManualEntryWorkspace } from "@/components/digitacao/manual-entry-workspace";
import {
  formatTerritoryZone,
  persistBlockAssignment,
  TerritoryReview,
  toggleBlockConferenceState,
} from "@/components/gestao/territory-review";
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

  test("workspace de digitação lista fichas sem misturar consulta de relatórios", () => {
    const markup = renderToStaticMarkup(
      React.createElement(ManualEntryWorkspace, {
        apiData: { properties: [], aces: [], cycles: [], entries: [] },
        saveManualEntry: async () => ({ ok: true }),
      }),
    );
    assert.match(markup, /Digitação de fichas/);
    assert.match(markup, /Fichas transcritas/);
    assert.doesNotMatch(
      markup,
      /Consolidados por período|Conferência e fechamento/,
    );
  });

  test("atribuição e conferência ficam no quarteirão sem cobertura ou ação por rua", () => {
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
    assert.match(markup, /Selecione o ACE responsável por este quarteirão/);
    assert.match(markup, /Conclua a conferência quando terminar/);
    assert.match(markup, /Sem atribuição/);
    assert.match(markup, /ACE ainda não sincronizou seu território/);
    assert.match(markup, /Concluir conferência do quarteirão 1/);
    assert.match(markup, /class="h-10 w-full/);
    assert.match(markup, /class="inline-flex h-10 w-full/);
    assert.match(markup, /Centro · Zona urbana/);
    assert.match(markup, /grid-cols-1 gap-4 xl:grid-cols-2/);
    assert.doesNotMatch(
      markup,
      /Endereços e situação cadastral|Buscar rua, bairro ou setor/,
    );
    assert.doesNotMatch(markup, /Validar cadastro|Reabrir<\/button>/);
    assert.doesNotMatch(markup, /Cobertura|\d+%/);
    const closed = toggleBlockConferenceState({}, "quarteirao-1");
    assert.equal(closed["quarteirao-1"], true);
    assert.equal(
      toggleBlockConferenceState(closed, "quarteirao-1")["quarteirao-1"],
      false,
    );
    assert.equal(formatTerritoryZone("RURAL"), "Zona rural");
  });

  test("persistência de atribuição envia ACE, quarteirão e ciclo via saveAssignment", async () => {
    let received: unknown;
    const result = await persistBlockAssignment({
      saveAssignment: async (input) => {
        received = input;
        return { ok: true };
      },
      input: {
        quarteiraoId: "quarteirao-1",
        aceId: "ace-1",
        cicloId: "ciclo-2026-6",
      },
      previousAceId: "",
    });

    assert.deepEqual(received, {
      quarteiraoId: "quarteirao-1",
      aceId: "ace-1",
      cicloId: "ciclo-2026-6",
    });
    assert.deepEqual(result, {
      ok: true,
      aceId: "ace-1",
      message: "Salvo pela API",
    });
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
    assert.match(occurrence, /Categoria\(s\) observada\(s\)/);
    assert.equal((occurrence.match(/type="checkbox"/g) ?? []).length, 5);
    assert.doesNotMatch(occurrence, /name="occurrenceCategory"[^>]*<select/);
    assert.doesNotMatch(occurrence, /fictícia adicionada/);
    assert.match(attachment, /type="file"/);
    assert.match(attachment, /conteúdo da imagem não é enviado/);
    assert.match(sync, /Sincronizar ficha/);
    assert.doesNotMatch(sync, /Simular estado da transmissão/);
  });
});
