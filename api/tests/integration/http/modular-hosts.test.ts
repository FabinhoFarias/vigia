import assert from "node:assert/strict";
import { afterEach, describe, test } from "node:test";
import { createMockDatabase } from "../../../database/mock/create-mock-database";
import { ConfiguredStockDeductionAdapter } from "../../../modules/campo/adapters/mock/configured-stock-deduction-adapter";
import { InMemoryAceOperationsRepository } from "../../../modules/campo/adapters/mock/mock-ace-operations-repository";
import { AceOperationUseCases } from "../../../modules/campo/application/ace-operations";
import type { InMemoryMockDatabase } from "../../../database/mock/create-mock-database";
import type { PlatformModuleCode } from "../../../core/domain/module-entitlement";

Reflect.set(process.env, "NODE_ENV", "test");
process.env.SENHA_DEMO = "vigia123";
process.env.API_JWT_SECRET = "test-secret-vigia-plus-32-characters-long";

function setModule(
  database: InMemoryMockDatabase,
  moduleCode: PlatformModuleCode,
  active: boolean,
  integrationMode: "INTERNO" | "EXTERNO_WEBHOOK" | "DESABILITADO",
) {
  const row = database.relational.findMany(
    "prefeitura_modulo",
    "lagoa-de-itaenga",
    { modulo_codigo: moduleCode },
  )[0];
  assert.ok(row);
  database.relational.update("prefeitura_modulo", row.id, "lagoa-de-itaenga", {
    ativo: active,
    modo_integracao: integrationMode,
  });
}

function registerVisit(
  database: InMemoryMockDatabase,
  operationUuid: string,
  quantity = 2,
) {
  return new InMemoryAceOperationsRepository(
    database,
    undefined,
    new ConfiguredStockDeductionAdapter(database),
  ).createVisit(
    {
      imovelId: "property-1",
      cicloId: "ciclo-2026-6",
      acesso: "REALIZADO",
      dataAtividade: "2026-11-24",
      formulario: {
        larvicida1Tipo: "Larvicida biológico Bti",
        larvicida1Quantidade: quantity,
      },
    },
    "u-4",
    "lagoa-de-itaenga",
    operationUuid,
  );
}

describe("hosts modulares e integração de doses", () => {
  let app:
    | Awaited<ReturnType<typeof import("../../../server/fastify-app").buildApp>>
    | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  test("Só Campo registra dose e bloqueia Estoque e Laboratório", async () => {
    const { buildCampoStandaloneHost } = await import(
      "../../../hosts/campo-standalone"
    );
    app = await buildCampoStandaloneHost({
      moduleEntitlements: [
        {
          municipalityId: "lagoa-de-itaenga",
          moduleCode: "ESTOQUE",
          active: false,
          integrationMode: "DESABILITADO",
        },
        {
          municipalityId: "lagoa-de-itaenga",
          moduleCode: "LABORATORIO",
          active: false,
          integrationMode: "DESABILITADO",
        },
      ],
    });
    const login = await app.inject({
      method: "POST",
      url: "/v1/auth/login",
      payload: {
        email: "teste@vigia.local",
        password: "vigia123",
        role: "AGENTE_CAMPO",
      },
    });
    assert.equal(login.statusCode, 200, login.body);
    const token = login.headers["set-cookie"]
      ?.toString()
      .match(/vigia_access_token=([^;]+)/)?.[1];
    assert.ok(token);
    const visit = await app.inject({
      method: "POST",
      url: "/v1/lagoa-de-itaenga/visitas",
      headers: {
        authorization: `Bearer ${token}`,
        "Idempotency-Key": "somente-campo-dose-01",
      },
      payload: {
        imovelId: "property-1",
        cicloId: "ciclo-2026-6",
        acesso: "REALIZADO",
        dataAtividade: "2026-11-24",
        larvicida1Tipo: "Larvicida biológico Bti",
        larvicida1Quantidade: 3,
      },
    });
    assert.equal(visit.statusCode, 201, visit.body);
    for (const path of ["estoque", "amostras"]) {
      const deniedResponse: {
        statusCode: number;
        body: string;
        json(): { error: { code: string } };
      } = await app.inject({
        method: "GET",
        url: `/v1/lagoa-de-itaenga/${path}`,
        headers: { authorization: `Bearer ${token}` },
      });
      assert.equal(deniedResponse.statusCode, 403, deniedResponse.body);
      assert.equal(deniedResponse.json().error.code, "MODULE_NOT_LICENSED");
    }
  });

  test("host Laboratório recebe amostra avulsa e permite tramitar o laudo", async () => {
    const { buildLaboratoryStandaloneHost } = await import(
      "../../../hosts/laboratorio-standalone"
    );
    const host = await buildLaboratoryStandaloneHost();
    app = host;
    const login = await host.inject({
      method: "POST",
      url: "/v1/auth/login",
      payload: {
        email: "lab@vigia.local",
        password: "vigia123",
        role: "LABORATORISTA",
      },
    });
    assert.equal(login.statusCode, 200, login.body);
    const token = login.headers["set-cookie"]
      ?.toString()
      .match(/vigia_access_token=([^;]+)/)?.[1];
    assert.ok(token);
    const headers = {
      authorization: `Bearer ${token}`,
      "Idempotency-Key": "amostra-parceira-01",
    };
    const created = await host.inject({
      method: "POST",
      url: "/v1/lagoa-de-itaenga/laboratorio/amostras",
      headers,
      payload: { codigo: "LACEN-EXT-001", origemSistema: "LACEN-PE" },
    });
    assert.equal(created.statusCode, 201, created.body);
    const sampleId = created.json().data.id as string;
    assert.equal(created.json().data.visita_id, null);
    const listed = await host.inject({
      method: "GET",
      url: "/v1/lagoa-de-itaenga/amostras",
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(listed.statusCode, 200, listed.body);
    const listedSample = listed
      .json()
      .data.find((sample: { id: string }) => sample.id === sampleId);
    assert.ok(listedSample, JSON.stringify(listed.json()));
    assert.equal(listedSample.visitId, "");
    assert.equal(listedSample.property.street, "Amostra externa");
    const received = await host.inject({
      method: "POST",
      url: `/v1/lagoa-de-itaenga/amostras/${sampleId}/recebimento`,
      headers: { authorization: `Bearer ${token}` },
      payload: {},
    });
    assert.equal(received.statusCode, 200, received.body);
    const analysis = await host.inject({
      method: "POST",
      url: `/v1/lagoa-de-itaenga/amostras/${sampleId}/analise`,
      headers: { authorization: `Bearer ${token}` },
      payload: {},
    });
    assert.equal(analysis.statusCode, 200, analysis.body);
    const result = await host.inject({
      method: "POST",
      url: `/v1/lagoa-de-itaenga/amostras/${sampleId}/resultado`,
      headers: { authorization: `Bearer ${token}` },
      payload: { resultado: "POSITIVO" },
    });
    assert.equal(result.statusCode, 201, result.body);
    assert.equal(result.json().data.resultado, "POSITIVO");
  });

  test("modo sem estoque registra aplicação, mas não toca no saldo", async () => {
    const database = createMockDatabase();
    setModule(database, "ESTOQUE", false, "DESABILITADO");
    const saldoInicial = Number(
      database.relational.findById(
        "produto_insumo",
        "bti-granulado",
        "lagoa-de-itaenga",
      )?.saldo,
    );
    const created = await registerVisit(database, "sem-estoque-01", 4);
    assert.equal(created.outcome, "created");
    assert.equal(
      database.relational.findMany("aplicacao_produto", "lagoa-de-itaenga", {
        operation_uuid: "sem-estoque-01:dose:1",
      }).length,
      1,
    );
    assert.equal(
      database.relational.findById(
        "produto_insumo",
        "bti-granulado",
        "lagoa-de-itaenga",
      )?.saldo,
      saldoInicial,
    );
    assert.equal(
      database.relational.findMany("movimentacao_estoque", "lagoa-de-itaenga", {
        tipo: "SAIDA_CAMPO",
      }).length,
      0,
    );
  });

  test("falha no adaptador de estoque reverte visita, depósitos e aplicações", async () => {
    const database = createMockDatabase();
    const operationUuid = "estoque-atomicidade-01";
    const repository = new InMemoryAceOperationsRepository(
      database,
      undefined,
      {
        async registrarDose() {
          throw new Error("falha simulada do adaptador de estoque");
        },
      },
    );
    const operations = new AceOperationUseCases(
      repository,
      database.relational,
    );

    await assert.rejects(
      operations.createVisit(
        {
          imovelId: "property-1",
          cicloId: "ciclo-2026-6",
          acesso: "REALIZADO",
          dataAtividade: "2026-11-24",
          formulario: {
            larvicida1Tipo: "Larvicida biológico Bti",
            larvicida1Quantidade: 2,
          },
        },
        "u-4",
        "lagoa-de-itaenga",
        operationUuid,
      ),
      /falha simulada/,
    );

    assert.equal(
      database.relational.findMany("visita", "lagoa-de-itaenga", {
        operation_uuid: operationUuid,
      }).length,
      0,
    );
    assert.equal(
      database.relational.findMany("observacao_deposito", "lagoa-de-itaenga", {
        visita_id: `visita:lagoa-de-itaenga:${operationUuid}`,
      }).length,
      0,
    );
    assert.equal(
      database.relational.findMany("aplicacao_produto", "lagoa-de-itaenga", {
        operation_uuid: `${operationUuid}:dose:1`,
      }).length,
      0,
    );
  });

  test("estoque interno abate saldo uma vez e registra divergência sem rejeitar visita", async () => {
    const database = createMockDatabase();
    setModule(database, "ESTOQUE", true, "INTERNO");
    const initial = Number(
      database.relational.findById(
        "produto_insumo",
        "bti-granulado",
        "lagoa-de-itaenga",
      )?.saldo,
    );
    const operationUuid = "estoque-interno-01";
    const created = await registerVisit(database, operationUuid, initial + 20);
    assert.equal(created.outcome, "created");
    assert.equal(
      database.relational.findById(
        "produto_insumo",
        "bti-granulado",
        "lagoa-de-itaenga",
      )?.saldo,
      -20,
    );
    assert.equal(
      database.relational.findMany("movimentacao_estoque", "lagoa-de-itaenga", {
        tipo: "SAIDA_CAMPO",
      }).length,
      1,
    );
    assert.equal(
      database.relational.findMany("pendencia_campo", "lagoa-de-itaenga", {
        tipo: "SALDO_DIVERGENTE",
      }).length,
      1,
    );
    const replay = await registerVisit(database, operationUuid, initial + 20);
    assert.equal(replay.outcome, "replayed");
    assert.equal(
      database.relational.findMany("movimentacao_estoque", "lagoa-de-itaenga", {
        tipo: "SAIDA_CAMPO",
      }).length,
      1,
    );
  });

  test("modo webhook grava evento de outbox idempotente sem abater estoque", async () => {
    const database = createMockDatabase();
    setModule(database, "ESTOQUE", false, "EXTERNO_WEBHOOK");
    const saldoInicial = Number(
      database.relational.findById(
        "produto_insumo",
        "bti-granulado",
        "lagoa-de-itaenga",
      )?.saldo,
    );
    const operationUuid = "estoque-webhook-01";
    await registerVisit(database, operationUuid, 5);
    await registerVisit(database, operationUuid, 5);
    const events = database.relational.findMany(
      "outbox_integracao",
      "lagoa-de-itaenga",
      { tipo_evento: "DoseMinistradaEvent" },
    );
    assert.equal(events.length, 1);
    assert.equal(
      database.relational.findById(
        "produto_insumo",
        "bti-granulado",
        "lagoa-de-itaenga",
      )?.saldo,
      saldoInicial,
    );
  });
});
