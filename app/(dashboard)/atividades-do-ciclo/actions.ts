"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { ApiServerFetchError, apiServerFetch } from "@/app/api/client";
import type { CreateTaskDTO, TaskDTO } from "@/app/api/contracts";

export type PlanningResult<T> =
  | { ok: true; data: T }
  | { ok: false; message: string };

async function withPlanning<T>(
  operation: () => Promise<T>,
): Promise<PlanningResult<T>> {
  try {
    const identity = await apiServerFetch<{ municipalityId: string }>(
      "/v1/auth/me",
    );
    const data = await operation();
    revalidateTag(`vigia:${identity.municipalityId}`, { expire: 0 });
    revalidatePath("/atividades-do-ciclo");
    revalidatePath("/painel");
    return { ok: true, data };
  } catch (error) {
    if (error instanceof ApiServerFetchError && error.status === 401)
      redirect("/login?redirect=%2Fatividades-do-ciclo&sessao=expirada");
    const status =
      error instanceof ApiServerFetchError
        ? ` (HTTP ${error.status}${error.diagnosticCode ? ` · ${error.diagnosticCode}` : ""})`
        : "";
    return {
      ok: false,
      message: `${error instanceof Error ? error.message : "Não foi possível salvar o planejamento."}${status}`,
    };
  }
}

export async function createCycleAction(input: {
  nome: string;
  inicio: string;
  fim: string;
  modalidades: string[];
}): Promise<PlanningResult<unknown>> {
  return withPlanning(() =>
    apiServerFetch("/v1/planejamento/ciclos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }),
  );
}

export async function updateCycleAction(
  id: string,
  input: {
    nome: string;
    inicio: string;
    fim: string;
    modalidades: string[];
  },
): Promise<PlanningResult<unknown>> {
  return withPlanning(() =>
    apiServerFetch(`/v1/planejamento/ciclos/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }),
  );
}

export async function publishCycleAction(
  id: string,
): Promise<PlanningResult<unknown>> {
  return withPlanning(() =>
    apiServerFetch(
      `/v1/planejamento/ciclos/${encodeURIComponent(id)}/publicar`,
      { method: "POST" },
    ),
  );
}

export async function addCycleAction(
  id: string,
  input: {
    titulo: string;
    descricao?: string;
    tipo: string;
    territorioId?: string;
    aceId?: string;
  },
): Promise<PlanningResult<unknown>> {
  return withPlanning(() =>
    apiServerFetch(`/v1/planejamento/ciclos/${encodeURIComponent(id)}/acoes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }),
  );
}

export async function createCycleTaskAction(
  input: CreateTaskDTO,
): Promise<PlanningResult<TaskDTO>> {
  return withPlanning(() =>
    apiServerFetch<TaskDTO>("/v1/tarefas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }),
  );
}

export async function submitCycleTaskAction(
  taskId: string,
): Promise<PlanningResult<TaskDTO>> {
  return withPlanning(() =>
    apiServerFetch<TaskDTO>(
      `/v1/tarefas/${encodeURIComponent(taskId)}/submit`,
      { method: "PATCH" },
    ),
  );
}

export async function reviewCycleTaskAction(
  taskId: string,
  decision: "APPROVE" | "RETURN",
  note?: string,
): Promise<PlanningResult<TaskDTO>> {
  return withPlanning(() =>
    apiServerFetch<TaskDTO>(
      `/v1/tarefas/${encodeURIComponent(taskId)}/review`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, note }),
      },
    ),
  );
}
