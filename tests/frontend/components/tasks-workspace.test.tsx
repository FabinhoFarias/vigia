import assert from "node:assert/strict";
import { test } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Role, TaskDTO } from "@/app/api/contracts";
import { TasksWorkspace } from "@/components/tarefas/tasks-workspace";

const sampleTask: TaskDTO = {
  id: "task-1",
  municipalityId: "lagoa-de-itaenga",
  cycleId: "ciclo-2026-6",
  title: "Conferir retorno pendente",
  description: "Visitar novamente o imóvel e atualizar a ficha.",
  assigneeId: "ace-1",
  createdById: "manager-1",
  dueDate: "2026-12-28",
  priority: "HIGH",
  originType: "VISIT_RETURN",
  originId: "return-1",
  status: "AWAITING_APPROVAL",
  completedAt: "2026-12-20T10:00:00.000Z",
  createdAt: "2026-12-19T10:00:00.000Z",
  updatedAt: "2026-12-20T10:00:00.000Z",
};

function workspaceMarkup(
  role: Role,
  tasks: TaskDTO[],
  actorId: string,
  cycleActions: Array<{
    id: string;
    title: string;
    description: string;
    activity: string;
    territoryName?: string;
    assigneeId?: string;
  }> = [],
) {
  return renderToStaticMarkup(
    React.createElement(TasksWorkspace, {
      cycleId: "ciclo-2026-6",
      cycleOpen: true,
      role,
      actorId,
      tasks,
      cycleActions,
      aces: [
        { id: "ace-1", name: "João Pedro Alves" },
        { id: "ace-2", name: "Ana Cláudia Melo" },
      ],
      territoryAceMap: { "territory-1": ["ace-1"] },
      standardActivityCatalog: ["LI", "PE"],
      activityOptions: ["Aplicação de larvicida", "Pesquisa vetorial especial"],
      standardActivities: ["LI"],
      canSaveStandardActivities: true,
      toggleStandardActivity: () => undefined,
      saveStandardActivities: async () => undefined,
      territories: [{ id: "territory-1", name: "Centro" }],
      addCycleAction: async () => ({ ok: true, data: { id: "action-1" } }),
      createTask: async () => ({ ok: true, data: sampleTask }),
      submitTask: async () => ({ ok: true, data: sampleTask }),
      reviewTask: async () => ({ ok: true, data: sampleTask }),
    }),
  );
}

test("gestor vê cadastro, fila municipal, filtro e ações de aprovação", () => {
  const markup = workspaceMarkup("GESTOR", [sampleTask], "manager-1");
  assert.match(markup, /Adicionar atividade ao ciclo/);
  assert.match(markup, /Atividades padrão do ciclo/);
  assert.match(markup, /Ação específica/);
  assert.match(markup, /Selecione uma atividade da instituição/);
  assert.match(markup, /Aplicação de larvicida/);
  assert.match(markup, /Salvar atividades padrão/);
  assert.match(markup, /Bairro ou território/);
  assert.match(markup, /Selecione um bairro/);
  assert.match(markup, /ACE responsável/);
  assert.match(markup, /type="checkbox"/);
  assert.match(markup, />\s*Todos\s*</);
  assert.match(markup, /Prazo/);
  assert.match(markup, /min="\d{4}-\d{2}-\d{2}"/);
  assert.match(markup, /Prioridade/);
  const titleOptions =
    markup.match(/<select name="title"[^>]*>[\s\S]*?<\/select>/)?.[0] ?? "";
  assert.match(titleOptions, /Aplicação de larvicida/);
  assert.doesNotMatch(titleOptions, /value="LI"/);
  assert.match(markup, /Aprovar atividade/);
  assert.match(markup, /Devolver para ajuste/);
  assert.match(markup, /Filtrar tarefas por responsável/);
  assert.match(markup, /João Pedro Alves/);
});

test("ACE vê apenas tarefa atribuída a si e encaminha para aprovação", () => {
  const ownTask = {
    ...sampleTask,
    assigneeId: "ace-1",
    status: "OPEN" as const,
  };
  const otherTask = {
    ...sampleTask,
    id: "task-2",
    title: "Tarefa de outro ACE",
    assigneeId: "ace-2",
  };
  const markup = workspaceMarkup("AGENTE_CAMPO", [ownTask], "ace-1");
  assert.match(markup, /Conferir retorno pendente/);
  assert.match(markup, /Marcar como feita \(aguardando aprovação\)/);
  assert.doesNotMatch(markup, /Adicionar atividade ao ciclo|Aprovar atividade/);
  const filteredMarkup = workspaceMarkup(
    "AGENTE_CAMPO",
    [ownTask, otherTask],
    "ace-1",
  );
  assert.doesNotMatch(filteredMarkup, /Tarefa de outro ACE/);
});

test("demais perfis autenticados só consultam as tarefas do seu usuário", () => {
  for (const role of [
    "LABORATORISTA",
    "DIGITADOR",
    "EPIDEMIOLOGISTA",
    "PROFISSIONAL_APS",
  ] as const) {
    const markup = workspaceMarkup(role, [sampleTask], "viewer");
    assert.doesNotMatch(
      markup,
      /Adicionar atividade ao ciclo|Aprovar atividade|Marcar como feita/,
    );
  }
});

test("ação territorial e tarefa atribuída aparecem como uma atividade única do ciclo", () => {
  const action = {
    id: "action-1",
    title: "Inspecionar pontos estratégicos",
    description: "Verificar os imóveis prioritários do bairro.",
    activity: "LI",
    territoryName: "Centro",
    assigneeId: "ace-1",
  };
  const linkedTask = {
    ...sampleTask,
    originType: "CYCLE_ACTION" as const,
    originId: action.id,
    title: action.title,
    description: action.description,
    status: "OPEN" as const,
  };
  const markup = workspaceMarkup("GESTOR", [linkedTask], "manager-1", [action]);

  assert.match(markup, /Ações e tarefas do ciclo/);
  assert.match(markup, /Inspecionar pontos estratégicos/);
  assert.match(markup, /Centro/);
  assert.equal(
    (markup.match(/Inspecionar pontos estratégicos/g) ?? []).length,
    1,
  );
  assert.doesNotMatch(markup, /Ações específicas por bairro/);
});
