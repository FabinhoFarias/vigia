import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { FastifyInstance } from "fastify";
import { createInMemoryDependencies } from "../../../hosts/hybrid-composition";

Reflect.set(process.env, "NODE_ENV", "test");
process.env.SENHA_DEMO = "vigia123";
process.env.API_JWT_SECRET = "test-secret-vigia-plus-32-characters-long";

let app: FastifyInstance;
const tokens = new Map<string, string>();

async function login(role: string, email: string) {
  const response = await app.inject({
    method: "POST",
    url: "/v1/auth/login",
    headers: { "content-type": "application/json" },
    payload: { email, password: "vigia123", role },
  });
  assert.equal(response.statusCode, 200, response.body);
  const token = response.headers["set-cookie"]
    ?.toString()
    .match(/vigia_access_token=([^;]+)/)?.[1];
  assert.ok(token);
  tokens.set(role + email, token);
  return token;
}

async function request(
  method: "GET" | "POST" | "PATCH",
  path: string,
  token: string,
  payload?: Record<string, unknown>,
) {
  return app.inject({
    method,
    url: path,
    headers: {
      authorization: `Bearer ${token}`,
      ...(payload ? { "content-type": "application/json" } : {}),
    },
    ...(payload ? { payload } : {}),
  });
}

before(async () => {
  const { buildApp } = await import("../../../server/fastify-app");
  app = await buildApp(createInMemoryDependencies());
  await login("GESTOR", "gestor@vigia.local");
  await login("ADMIN", "mariana.santos@saude.itaenga.pe.gov.br");
  await login("AGENTE_CAMPO", "agente_campo@vigia.local");
});

after(async () => app.close());

test("gestor cadastra, ACE envia e gestor aprova atividade da própria prefeitura", async () => {
  const manager = tokens.get("GESTORgestor@vigia.local")!;
  const ace = tokens.get("AGENTE_CAMPOagente_campo@vigia.local")!;
  const coveragePath = "/v1/lagoa-de-itaenga/cobertura?cicloId=ciclo-2026-6";
  const cacheMiss = await request("GET", coveragePath, manager);
  assert.equal(cacheMiss.headers["x-cache"], "MISS");
  const cacheHit = await request("GET", coveragePath, manager);
  assert.equal(cacheHit.headers["x-cache"], "HIT");
  const aceIdentity = await request("GET", "/v1/lagoa-de-itaenga/auth/me", ace);
  const actorId = aceIdentity.json().data.id as string;
  const visitRows = await request(
    "GET",
    "/v1/lagoa-de-itaenga/visitas",
    manager,
  );
  const visitOriginId = visitRows
    .json()
    .data.find((visit: { aceId?: string }) => visit.aceId === actorId)?.id as
    | string
    | undefined;
  assert.ok(visitOriginId, "fixture deve conter visita registrada pelo ACE");
  const created = await request(
    "POST",
    "/v1/lagoa-de-itaenga/tarefas",
    manager,
    {
      cycleId: "ciclo-2026-6",
      title: "Conferir retorno pendente",
      description: "Realizar o retorno e atualizar a ficha do imóvel.",
      assigneeId: actorId,
      dueDate: "2026-12-28",
      priority: "HIGH",
      originType: "VISIT_RETURN",
      originId: visitOriginId,
    },
  );
  assert.equal(created.statusCode, 201, created.body);
  assert.equal(
    (await request("GET", coveragePath, manager)).headers["x-cache"],
    "MISS",
    "cadastro de tarefa invalida leituras do município",
  );
  const task = created.json().data;
  assert.equal(task.status, "OPEN");
  assert.equal(task.assigneeId, actorId);
  assert.equal(task.cycleId, "ciclo-2026-6");
  assert.equal(task.originType, "VISIT_RETURN");
  assert.equal(task.originId, visitOriginId);
  const crossMunicipalityCycle = await request(
    "POST",
    "/v1/lagoa-de-itaenga/tarefas",
    manager,
    {
      cycleId: "recife-ciclo-2026-6",
      title: "Ciclo de outro município",
      description: "Não pode ser vinculado a esta prefeitura.",
      assigneeId: actorId,
      dueDate: "2026-12-29",
      priority: "NORMAL",
    },
  );
  assert.equal(crossMunicipalityCycle.statusCode, 409);
  assert.equal(
    crossMunicipalityCycle.json().error.code,
    "PERSISTENCE_TENANT_MISMATCH",
  );
  const crossMunicipalityAssignee = await request(
    "POST",
    "/v1/lagoa-de-itaenga/tarefas",
    manager,
    {
      cycleId: "ciclo-2026-6",
      title: "ACE de outro município",
      description: "A referência de responsável deve respeitar o tenant.",
      assigneeId: "recife-u-4",
      dueDate: "2026-12-29",
      priority: "NORMAL",
    },
  );
  assert.equal(crossMunicipalityAssignee.statusCode, 409);
  assert.equal(
    crossMunicipalityAssignee.json().error.code,
    "PERSISTENCE_TENANT_MISMATCH",
  );
  const crossMunicipalityOrigin = await request(
    "POST",
    "/v1/lagoa-de-itaenga/tarefas",
    manager,
    {
      cycleId: "ciclo-2026-6",
      title: "Origem territorial de outro município",
      description: "A origem não pode atravessar o tenant.",
      assigneeId: actorId,
      dueDate: "2026-12-29",
      priority: "NORMAL",
      originType: "TERRITORY_DIVERGENCE",
      originId: "recife-quarteirao-1",
    },
  );
  assert.equal(crossMunicipalityOrigin.statusCode, 409);
  assert.equal(
    crossMunicipalityOrigin.json().error.code,
    "PERSISTENCE_TENANT_MISMATCH",
  );
  assert.equal(
    task.createdById,
    (await request("GET", "/v1/lagoa-de-itaenga/auth/me", manager)).json().data
      .id,
  );

  const ownQueue = await request(
    "GET",
    "/v1/lagoa-de-itaenga/tarefas?cycleId=ciclo-2026-6",
    ace,
  );
  assert.equal(ownQueue.statusCode, 200);
  assert.ok(
    ownQueue.json().data.some((item: { id: string }) => item.id === task.id),
  );
  const otherCycleQueue = await request(
    "GET",
    "/v1/lagoa-de-itaenga/tarefas?cycleId=ciclo-2026-5",
    ace,
  );
  assert.equal(
    otherCycleQueue
      .json()
      .data.some((item: { id: string }) => item.id === task.id),
    false,
  );

  const submitted = await request(
    "PATCH",
    `/v1/lagoa-de-itaenga/tarefas/${task.id}/submit`,
    ace,
  );
  assert.equal(submitted.statusCode, 200, submitted.body);
  assert.equal(
    (await request("GET", coveragePath, manager)).headers["x-cache"],
    "MISS",
    "envio para aprovação invalida leituras do município",
  );
  assert.equal(submitted.json().data.status, "AWAITING_APPROVAL");
  assert.ok(submitted.json().data.completedAt);

  const duplicateSubmit = await request(
    "PATCH",
    `/v1/lagoa-de-itaenga/tarefas/${task.id}/submit`,
    ace,
  );
  assert.equal(duplicateSubmit.statusCode, 409);

  const approved = await request(
    "PATCH",
    `/v1/lagoa-de-itaenga/tarefas/${task.id}/review`,
    manager,
    { decision: "APPROVE" },
  );
  assert.equal(approved.statusCode, 200, approved.body);
  assert.equal(
    (await request("GET", coveragePath, manager)).headers["x-cache"],
    "MISS",
    "aprovação invalida leituras do município",
  );
  assert.equal(approved.json().data.status, "APPROVED");
  assert.ok(approved.json().data.approvedAt);
  assert.equal(
    approved.json().data.approvedById,
    (await request("GET", "/v1/lagoa-de-itaenga/auth/me", manager)).json().data
      .id,
  );
});

test("listagem exige ciclo existente e não expõe tarefas de outro município", async () => {
  const manager = tokens.get("GESTORgestor@vigia.local")!;
  const missingCycle = await request(
    "GET",
    "/v1/lagoa-de-itaenga/tarefas",
    manager,
  );
  assert.equal(missingCycle.statusCode, 400);

  const invalidCycle = await request(
    "GET",
    "/v1/lagoa-de-itaenga/tarefas?cycleId=ciclo-inexistente",
    manager,
  );
  assert.equal(invalidCycle.statusCode, 404);

  const crossMunicipality = await request(
    "GET",
    "/v1/recife/tarefas?cycleId=ciclo-2026-6",
    manager,
  );
  assert.equal(crossMunicipality.statusCode, 403);
});

test("ACE não cadastra, não aprova e só executa tarefas atribuídas a si", async () => {
  const manager = tokens.get("GESTORgestor@vigia.local")!;
  const ace = tokens.get("AGENTE_CAMPOagente_campo@vigia.local")!;
  const [aceIdentity, anotherIdentity] = await Promise.all([
    request("GET", "/v1/lagoa-de-itaenga/auth/me", ace),
    Promise.resolve({ json: () => ({ data: { id: "u-5" } }) }),
  ]);
  const ownId = aceIdentity.json().data.id as string;
  const otherId = anotherIdentity.json().data.id as string;
  const blocks = await request(
    "GET",
    "/v1/lagoa-de-itaenga/quarteiroes",
    manager,
  );
  const assignedBlock = blocks
    .json()
    .data.find((block: { aceId?: string }) => block.aceId === otherId);
  assert.ok(assignedBlock, "fixture deve atribuir bloco ao ACE da tarefa");
  const created = await request(
    "POST",
    "/v1/lagoa-de-itaenga/tarefas",
    manager,
    {
      cycleId: "ciclo-2026-6",
      title: "Atividade atribuída a outro ACE",
      description: "Não deve aparecer na fila do primeiro ACE.",
      assigneeId: otherId,
      dueDate: "2026-12-29",
      priority: "NORMAL",
      originType: "TERRITORY_DIVERGENCE",
      originId: assignedBlock.id,
    },
  );
  assert.equal(created.statusCode, 201, created.body);
  const taskId = created.json().data.id as string;

  const aceCreate = await request("POST", "/v1/lagoa-de-itaenga/tarefas", ace, {
    title: "Tentativa sem autorização",
    description: "ACE não cadastra atividades.",
    assigneeId: ownId,
    dueDate: "2026-12-29",
    priority: "NORMAL",
  });
  assert.equal(aceCreate.statusCode, 403);
  const aceApproval = await request(
    "PATCH",
    `/v1/lagoa-de-itaenga/tarefas/${taskId}/review`,
    ace,
    { decision: "APPROVE" },
  );
  assert.equal(aceApproval.statusCode, 403);

  const ownQueue = await request(
    "GET",
    "/v1/lagoa-de-itaenga/tarefas?cycleId=ciclo-2026-6",
    ace,
  );
  assert.equal(ownQueue.statusCode, 200);
  assert.equal(
    ownQueue.json().data.some((item: { id: string }) => item.id === taskId),
    false,
  );
  const spoofedFilter = await request(
    "GET",
    "/v1/lagoa-de-itaenga/tarefas?cycleId=ciclo-2026-6&assigneeId=u-5",
    ace,
  );
  assert.ok(
    spoofedFilter
      .json()
      .data.every((item: { assigneeId: string }) => item.assigneeId === ownId),
  );
  const managerQueue = await request(
    "GET",
    "/v1/lagoa-de-itaenga/tarefas?cycleId=ciclo-2026-6",
    manager,
  );
  assert.equal(
    managerQueue.json().data.some((item: { id: string }) => item.id === taskId),
    true,
  );
  const byAssignee = await request(
    "GET",
    `/v1/lagoa-de-itaenga/tarefas?cycleId=ciclo-2026-6&assigneeId=${encodeURIComponent(otherId)}`,
    manager,
  );
  assert.ok(
    byAssignee
      .json()
      .data.every(
        (item: { assigneeId: string }) => item.assigneeId === otherId,
      ),
  );
  const byStatus = await request(
    "GET",
    "/v1/lagoa-de-itaenga/tarefas?cycleId=ciclo-2026-6&status=OPEN",
    manager,
  );
  assert.ok(
    byStatus
      .json()
      .data.every((item: { status: string }) => item.status === "OPEN"),
  );
  const invalidStatus = await request(
    "GET",
    "/v1/lagoa-de-itaenga/tarefas?cycleId=ciclo-2026-6&status=INVALID",
    manager,
  );
  assert.equal(invalidStatus.statusCode, 400);

  const crossTenant = await request(
    "GET",
    "/v1/recife/tarefas?cycleId=ciclo-2026-6",
    ace,
  );
  assert.equal(crossTenant.statusCode, 403);
});

test("devolução pelo gestor exige motivo e retorna a atividade para ajuste", async () => {
  const manager = tokens.get("GESTORgestor@vigia.local")!;
  const ace = tokens.get("AGENTE_CAMPOagente_campo@vigia.local")!;
  const actorId = (
    await request("GET", "/v1/lagoa-de-itaenga/auth/me", ace)
  ).json().data.id as string;
  const visitOriginId = (
    await request("GET", "/v1/lagoa-de-itaenga/visitas", manager)
  )
    .json()
    .data.find((visit: { aceId?: string }) => visit.aceId === actorId)?.id as
    | string
    | undefined;
  assert.ok(visitOriginId, "fixture deve conter visita atribuída ao ACE");
  const created = await request(
    "POST",
    "/v1/lagoa-de-itaenga/tarefas",
    manager,
    {
      cycleId: "ciclo-2026-6",
      title: "Revisar local de visita",
      description: "Confirmar registro de retorno.",
      assigneeId: actorId,
      dueDate: "2026-12-30",
      priority: "NORMAL",
      originType: "VISIT_RETURN",
      originId: visitOriginId,
    },
  );
  const taskId = created.json().data.id as string;
  await request("PATCH", `/v1/lagoa-de-itaenga/tarefas/${taskId}/submit`, ace);

  const missingNote = await request(
    "PATCH",
    `/v1/lagoa-de-itaenga/tarefas/${taskId}/review`,
    manager,
    { decision: "RETURN" },
  );
  assert.equal(missingNote.statusCode, 400);

  const returned = await request(
    "PATCH",
    `/v1/lagoa-de-itaenga/tarefas/${taskId}/review`,
    manager,
    { decision: "RETURN", note: "Anexe a confirmação do imóvel visitado." },
  );
  assert.equal(returned.statusCode, 200, returned.body);
  assert.equal(returned.json().data.status, "IN_PROGRESS");
  assert.equal(
    returned.json().data.reviewNote,
    "Anexe a confirmação do imóvel visitado.",
  );

  const doubleReview = await request(
    "PATCH",
    `/v1/lagoa-de-itaenga/tarefas/${taskId}/review`,
    manager,
    { decision: "APPROVE" },
  );
  assert.equal(doubleReview.statusCode, 409);

  const resubmitted = await request(
    "PATCH",
    `/v1/lagoa-de-itaenga/tarefas/${taskId}/submit`,
    ace,
  );
  assert.equal(resubmitted.statusCode, 200, resubmitted.body);
  assert.equal(resubmitted.json().data.status, "AWAITING_APPROVAL");
  assert.ok(resubmitted.json().data.completedAt);
});

test("ADMIN consulta e aprova a fila do município", async () => {
  const admin = tokens.get("ADMINmariana.santos@saude.itaenga.pe.gov.br")!;
  const ace = tokens.get("AGENTE_CAMPOagente_campo@vigia.local")!;
  const assigneeId = (
    await request("GET", "/v1/lagoa-de-itaenga/auth/me", ace)
  ).json().data.id as string;
  const blockRows = await request(
    "GET",
    "/v1/lagoa-de-itaenga/quarteiroes",
    admin,
  );
  const territoryOriginId = blockRows
    .json()
    .data.find(
      (block: { id: string; aceId?: string }) => block.aceId === assigneeId,
    )?.id as string | undefined;
  assert.ok(territoryOriginId, "fixture deve atribuir um bloco ao ACE");
  const created = await request("POST", "/v1/lagoa-de-itaenga/tarefas", admin, {
    title: "Atividade criada pelo admin",
    description: "Conferir escopo e permissão administrativa.",
    cycleId: "ciclo-2026-6",
    assigneeId,
    dueDate: "2026-12-30",
    priority: "NORMAL",
    originType: "TERRITORY_DIVERGENCE",
    originId: territoryOriginId,
  });
  assert.equal(created.statusCode, 201, created.body);
  assert.equal(created.json().data.originType, "TERRITORY_DIVERGENCE");
  assert.equal(created.json().data.originId, territoryOriginId);
  const queue = await request(
    "GET",
    "/v1/lagoa-de-itaenga/tarefas?cycleId=ciclo-2026-6",
    admin,
  );
  assert.ok(
    queue
      .json()
      .data.some((task: { id: string }) => task.id === created.json().data.id),
  );
});
