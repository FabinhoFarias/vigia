import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { FastifyInstance } from "fastify";
import type { ApiUseCases } from "../../../hosts/api-use-cases";
import type { ModuleDriver } from "../../../hosts/hybrid-composition";
import type { StockDeductionPort } from "../../../modules/campo/application/stock-deduction-port";
import { InMemoryDomainEventBus } from "../../../core/adapters/mock/in-memory-domain-event-bus";
import { createMockDatabase } from "../../../database/mock/create-mock-database";
import { createInMemoryDependencies } from "../../../hosts/api-dependencies";
import { composeHybridDependencies } from "../../../hosts/hybrid-composition";
import { buildApp } from "../../../server/fastify-app";
import { NoOpStockDeductionAdapter } from "../../../modules/campo/adapters/mock/noop-stock-deduction-adapter";

Reflect.set(process.env, "NODE_ENV", "test");
process.env.SENHA_DEMO = "vigia123";
process.env.API_JWT_SECRET = "test-secret-vigia-plus-32-characters-long";

const municipioId = "lagoa-de-itaenga";
const cicloId = "ciclo-2026-6";
const data = "2026-12-13";
const modes = {
  territorios: "mock",
  campo: "mock",
  estoque: "mock",
  laboratorio: "mock",
  gestao: "mock",
} as const;

async function authenticate(app: FastifyInstance, role: string) {
  const response = await app.inject({
    method: "POST",
    url: "/v1/auth/login",
    payload: {
      email: `${role.toLocaleLowerCase("pt-BR")}@vigia.local`,
      password: "vigia123",
      role,
    },
  });
  assert.equal(response.statusCode, 200, `login ${role}`);
  const cookie = response.headers["set-cookie"];
  assert.ok(cookie, `cookie ${role}`);
  const token = /(?:^|,\s*)vigia_access_token=([^;]+)/.exec(
    String(cookie),
  )?.[1];
  assert.ok(token, `token ${role}`);
  return token;
}

function request(
  app: FastifyInstance,
  path: string,
  token: string,
  method: "GET" | "POST" = "GET",
  payload?: Record<string, unknown>,
) {
  return app.inject({
    method,
    url: `/v1/${municipioId}${path}`,
    headers: { authorization: `Bearer ${token}` },
    ...(payload ? { payload } : {}),
  });
}

function withBoundMethods<T extends object>(
  target: T,
  overrides: Partial<T>,
): T {
  return new Proxy(target, {
    get(instance, property, receiver) {
      if (property in overrides) return Reflect.get(overrides, property);
      const value = Reflect.get(instance, property, receiver);
      return typeof value === "function" ? value.bind(instance) : value;
    },
  });
}

function moduleDriver(
  module: ModuleDriver["module"],
  dependencies: Partial<ApiUseCases>,
): ModuleDriver {
  return { module, createDependencies: () => dependencies };
}

function visitPayload(operationUuid: string, quantity = 3) {
  return {
    imovelId: "property-100",
    cicloId,
    operationUuid,
    dataAtividade: data,
    acesso: "REALIZADO",
    imovelInspecionado: "S",
    imovelTratado: "S",
    deposito_A1: 2,
    larvicida1Tipo: "Larvicida biológico Bti",
    larvicida1Quantidade: quantity,
    larvicida1Depositos: 2,
  };
}

describe("integração incremental por HTTP", () => {
  test("Campo real com Estoque, Territórios e Gestão mockados", async () => {
    const eventBus = new InMemoryDomainEventBus();
    const database = createMockDatabase();
    const dependencies = createInMemoryDependencies(
      {},
      { database, domainEventBus: eventBus },
    );
    const visitsWrittenByField: string[] = [];
    const aceOperations = withBoundMethods(dependencies.aceOperations, {
      createVisit: async (
        ...args: Parameters<ApiUseCases["aceOperations"]["createVisit"]>
      ) => {
        const result = await dependencies.aceOperations.createVisit(...args);
        if (result.outcome === "created") visitsWrittenByField.push(args[3]);
        return result;
      },
    });
    const driverModes = { ...modes, campo: "real" } as const;
    const app = await buildApp(
      composeHybridDependencies(
        dependencies,
        [
          moduleDriver("CAMPO", {
            aceOperations,
            syncOperations: dependencies.syncOperations,
            attachmentStorage: dependencies.attachmentStorage,
          }),
        ],
        driverModes,
      ),
      { moduleModes: driverModes },
    );
    try {
      const aceToken = await authenticate(app, "AGENTE_CAMPO");
      const managerToken = await authenticate(app, "GESTOR");
      const beforeStockResponse = await request(app, "/estoque", managerToken);
      assert.equal(beforeStockResponse.statusCode, 200);
      const beforeStock = beforeStockResponse.json().data as Array<{
        nome: string;
        saldo: number;
      }>;
      const productBefore = beforeStock.find((product) =>
        product.nome.includes("Bti"),
      );
      assert.ok(productBefore, "catálogo contém Bti");
      const reportBeforeResponse = await request(
        app,
        `/relatorios/diario?data=${data}&cicloId=${cicloId}&aceId=u-4`,
        managerToken,
      );
      assert.equal(reportBeforeResponse.statusCode, 200);
      const reportBefore = reportBeforeResponse.json().data as {
        visitas: number;
      };

      const operationUuid = "incremental-campo-real-001";
      const created = await request(
        app,
        "/visitas",
        aceToken,
        "POST",
        visitPayload(operationUuid),
      );
      assert.equal(created.statusCode, 201, created.body);
      assert.deepEqual(visitsWrittenByField, [operationUuid]);

      const stockAfterResponse = await request(app, "/estoque", managerToken);
      const stockAfter = stockAfterResponse.json().data as Array<{
        nome: string;
        saldo: number;
      }>;
      const productAfter = stockAfter.find((product) =>
        product.nome.includes("Bti"),
      );
      assert.equal(stockAfterResponse.statusCode, 200);
      assert.equal(productAfter?.saldo, productBefore.saldo - 3);

      const reportAfterResponse = await request(
        app,
        `/relatorios/diario?data=${data}&cicloId=${cicloId}&aceId=u-4`,
        managerToken,
      );
      const reportAfter = reportAfterResponse.json().data as {
        visitas: number;
        totals: { completed: number; treated: number };
      };
      assert.equal(reportAfterResponse.statusCode, 200);
      assert.equal(reportAfter.visitas, reportBefore.visitas + 1);
      assert.ok(reportAfter.totals.completed > 0);
      assert.ok(reportAfter.totals.treated > 0);
    } finally {
      await app.close();
    }
  });

  test("Campo e Estoque reais com Laboratório e Gestão mockados; amostra chega por evento", async () => {
    const eventBus = new InMemoryDomainEventBus();
    const database = createMockDatabase();
    const deductions: Array<{ produtoId?: string; quantidadeDoses: number }> =
      [];
    const stockAdapter: StockDeductionPort = {
      async registrarDose(dose) {
        deductions.push(dose);
        if (!dose.produtoId) return;
        const row = database.relational.findById<
          Record<string, unknown> & { id: string; prefeitura_id: string }
        >("produto_insumo", dose.produtoId, dose.prefeituraId);
        if (!row) return;
        const saldoAnterior = Number(row.saldo ?? 0);
        const saldoResultante = saldoAnterior - dose.quantidadeDoses;
        database.relational.update(
          "produto_insumo",
          row.id,
          dose.prefeituraId,
          {
            saldo: saldoResultante,
          },
        );
        database.relational.insert("movimentacao_estoque", dose.prefeituraId, {
          id: `incremental-movement:${dose.operationUuid}`,
          prefeitura_id: dose.prefeituraId,
          produto_id: row.id,
          autor_id: dose.responsavelId,
          tipo: "SAIDA_CAMPO",
          quantidade: dose.quantidadeDoses,
          saldoAnterior,
          saldoAtual: saldoResultante,
          unidade: dose.unidadeMedida,
          data: dose.ocorridoEm.slice(0, 10),
          origem: "CAMPO",
          operation_uuid: dose.operationUuid,
        });
        if (saldoResultante < 0) {
          database.relational.insert("pendencia_campo", dose.prefeituraId, {
            id: `incremental-divergence:${dose.operationUuid}`,
            prefeitura_id: dose.prefeituraId,
            visita_origem_id: dose.visitaId,
            imovel_id: dose.imovelId,
            responsavel_id: dose.responsavelId,
            tipo: "SALDO_DIVERGENTE",
            saldo_anterior: saldoAnterior,
            quantidade_consumida: dose.quantidadeDoses,
            saldo_resultante: saldoResultante,
            status: "PENDENTE_CONCILIACAO",
          });
        }
      },
    };
    const dependencies = createInMemoryDependencies(
      {},
      { database, domainEventBus: eventBus, stockDeduction: stockAdapter },
    );
    const pendingEvents: Promise<void>[] = [];
    eventBus.subscribe("Campo.VisitaRegistrada", async (event) => {
      const payload = event.payload;
      const actorId = String(payload.actorId);
      dependencies.laboratoryOperations!.createExternalSample(
        {
          codigo: `AMOSTRA-${event.eventId}`,
          visitaId: String(payload.visitId),
          imovelId: String(payload.propertyId),
          coletadaEm: String(payload.occurredAt),
          origemSistema: "CAMPO",
        },
        event.prefeituraId,
        actorId,
        undefined,
        `${event.eventId}:sample`,
      );
    });
    const aceOperations = withBoundMethods(dependencies.aceOperations, {
      createVisit: async (
        ...args: Parameters<ApiUseCases["aceOperations"]["createVisit"]>
      ) => {
        const [payload, actorId, prefeituraId, operationUuid] = args;
        const result = await dependencies.aceOperations.createVisit(...args);
        const form = (payload.formulario ?? payload) as Record<string, unknown>;
        if (
          result.outcome === "created" &&
          Number(form.quantidadeTubitos ?? 0) > 0
        ) {
          pendingEvents.push(
            eventBus.publish({
              eventId: operationUuid,
              eventName: "Campo.VisitaRegistrada",
              occurredAt: String(
                result.record.dataAtividade ?? new Date().toISOString(),
              ),
              plataformaId: "plataforma-vigia",
              prefeituraId,
              payload: {
                actorId,
                visitId: result.record.id,
                propertyId: result.record.imovelId,
                occurredAt:
                  result.record.dataAtividade ?? new Date().toISOString(),
              },
            }),
          );
        }
        return result;
      },
    });
    const inventoryOperations = withBoundMethods(
      dependencies.inventoryOperations!,
      {},
    );
    const driverModes = { ...modes, campo: "real", estoque: "real" } as const;
    const app = await buildApp(
      composeHybridDependencies(
        dependencies,
        [
          moduleDriver("CAMPO", {
            aceOperations,
            syncOperations: dependencies.syncOperations,
            attachmentStorage: dependencies.attachmentStorage,
          }),
          moduleDriver("ESTOQUE", {
            inventoryOperations,
            stockProductReader: dependencies.stockProductReader,
          }),
        ],
        driverModes,
      ),
      { moduleModes: driverModes },
    );
    try {
      const aceToken = await authenticate(app, "AGENTE_CAMPO");
      const managerToken = await authenticate(app, "GESTOR");
      const laboratoristaToken = await authenticate(app, "LABORATORISTA");
      const initialStockResponse = await request(app, "/estoque", managerToken);
      const initialStock = initialStockResponse.json().data as Array<{
        nome: string;
        saldo: number;
      }>;
      const bti = initialStock.find((product) => product.nome.includes("Bti"));
      assert.ok(bti, "catálogo contém Bti");
      const operationUuid = "incremental-field-and-stock-002";
      const created = await request(app, "/visitas", aceToken, "POST", {
        ...visitPayload(operationUuid, bti.saldo + 2),
        quantidadeTubitos: 1,
      });
      assert.equal(created.statusCode, 201, created.body);
      await Promise.all(pendingEvents);
      assert.equal(deductions.length, 1);
      const stockAfter = database.relational.findById<
        Record<string, unknown> & {
          id: string;
          prefeitura_id: string;
          saldo: number;
        }
      >("produto_insumo", String(deductions[0]?.produtoId), municipioId);
      assert.ok(
        (stockAfter?.saldo ?? 0) < 0,
        "adaptador de estoque aplicou a saída",
      );
      const pending = database.relational.findMany(
        "pendencia_campo",
        municipioId,
        {
          tipo: "SALDO_DIVERGENTE",
        },
      );
      assert.ok(
        pending.some(
          (item) => item.visita_origem_id === created.json().data.id,
        ),
      );

      const samplesResponse = await request(
        app,
        "/amostras",
        laboratoristaToken,
      );
      assert.equal(samplesResponse.statusCode, 200, samplesResponse.body);
      const samples = samplesResponse.json().data as Array<
        Record<string, unknown>
      >;
      assert.ok(
        samples.some((sample) => sample.visitId === created.json().data.id),
      );
    } finally {
      await app.close();
    }
  });

  test("oferta Só Campo mantém doses sem Estoque/Laboratório e bloqueia os módulos", async () => {
    const database = createMockDatabase();
    const dependencies = createInMemoryDependencies(
      {},
      { database, stockDeduction: new NoOpStockDeductionAdapter() },
    );
    const driverModes = { ...modes, campo: "real" } as const;
    const aceOperations = withBoundMethods(dependencies.aceOperations, {});
    const app = await buildApp(
      composeHybridDependencies(
        dependencies,
        [
          moduleDriver("CAMPO", {
            aceOperations,
            syncOperations: dependencies.syncOperations,
            attachmentStorage: dependencies.attachmentStorage,
          }),
        ],
        driverModes,
      ),
      { enabledModules: ["TERRITORIOS", "CAMPO"], moduleModes: driverModes },
    );
    try {
      const aceToken = await authenticate(app, "AGENTE_CAMPO");
      const beforeApplications = database.relational.findMany(
        "aplicacao_produto",
        municipioId,
      ).length;
      const created = await request(
        app,
        "/visitas",
        aceToken,
        "POST",
        visitPayload("incremental-solo-field-003"),
      );
      assert.equal(created.statusCode, 201, created.body);
      assert.equal(
        database.relational.findMany("aplicacao_produto", municipioId).length,
        beforeApplications + 1,
      );
      assert.equal(
        (await request(app, "/estoque/insumos", aceToken)).statusCode,
        403,
      );
      const unavailableLab = await request(app, "/amostras", aceToken);
      assert.equal(unavailableLab.statusCode, 403);
      assert.equal(unavailableLab.json().error.code, "MODULE_NOT_LICENSED");
    } finally {
      await app.close();
    }
  });

  test("os cinco módulos reais compõem rotas HTTP com todas as portas atribuídas", async () => {
    const database = createMockDatabase();
    const dependencies = createInMemoryDependencies({}, { database });
    const driverModes = {
      territorios: "real",
      campo: "real",
      estoque: "real",
      laboratorio: "real",
      gestao: "real",
    } as const;
    const app = await buildApp(
      composeHybridDependencies(
        dependencies,
        [
          moduleDriver("TERRITORIOS", {
            properties: dependencies.properties,
            territoryReader: dependencies.territoryReader,
          }),
          moduleDriver("CAMPO", {
            aceOperations: dependencies.aceOperations,
            syncOperations: dependencies.syncOperations,
            attachmentStorage: dependencies.attachmentStorage,
          }),
          moduleDriver("ESTOQUE", {
            inventoryOperations: dependencies.inventoryOperations,
            stockProductReader: dependencies.stockProductReader,
          }),
          moduleDriver("LABORATORIO", {
            laboratoryOperations: dependencies.laboratoryOperations,
            sampleReader: dependencies.sampleReader,
          }),
          moduleDriver("GESTAO", {
            planningOperations: dependencies.planningOperations,
            sanitationOperations: dependencies.sanitationOperations,
            operationalReports: dependencies.operationalReports,
            resolveReportPeriod: dependencies.resolveReportPeriod,
            planningCycleReader: dependencies.planningCycleReader,
            taskOperations: dependencies.taskOperations,
          }),
        ],
        driverModes,
      ),
      { moduleModes: driverModes },
    );
    try {
      const token = await authenticate(app, "GESTOR");
      for (const path of [
        "/territorios",
        "/estoque",
        "/amostras",
        "/planejamento/ciclos",
      ]) {
        const response = await request(app, path, token);
        assert.equal(response.statusCode, 200, `${path}: ${response.body}`);
      }
    } finally {
      await app.close();
    }
  });
});
