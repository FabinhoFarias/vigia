"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { ApiServerFetchError, apiServerFetch } from "@/app/api/client";

export type StockMutationResult =
  | {
      ok: true;
      stock: unknown[];
      movements: unknown[];
      consumption: unknown[];
      movement: unknown;
    }
  | { ok: false; message: string };

export async function recordStockMovementAction(input: {
  produtoId: string;
  tipo: "ENTRADA" | "SAIDA" | "AJUSTE";
  quantidade: number;
  data?: string;
  observacao?: string;
}): Promise<StockMutationResult> {
  try {
    const identity = await apiServerFetch<{ municipalityId: string }>(
      "/v1/auth/me",
    );
    const movement = await apiServerFetch<unknown>(
      "/v1/estoque/movimentacoes",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          produtoId: input.produtoId,
          tipo: input.tipo,
          quantidade: input.quantidade,
          ...(input.data ? { data: input.data } : {}),
          ...(input.observacao?.trim()
            ? { observacao: input.observacao.trim() }
            : {}),
        }),
      },
    );
    revalidateTag(`vigia:${identity.municipalityId}`, { expire: 0 });
    revalidatePath("/estoque");
    const [stock, movements, consumption] = await Promise.all([
      apiServerFetch<unknown[]>("/v1/estoque"),
      apiServerFetch<unknown[]>("/v1/estoque/movimentacoes"),
      apiServerFetch<unknown[]>("/v1/estoque/consumo"),
    ]);
    return {
      ok: true,
      stock: Array.isArray(stock) ? stock : [],
      movements: Array.isArray(movements) ? movements : [],
      consumption: Array.isArray(consumption) ? consumption : [],
      movement,
    };
  } catch (error) {
    if (error instanceof ApiServerFetchError && error.status === 401)
      redirect("/login?redirect=%2Festoque&sessao=expirada");
    const status =
      error instanceof ApiServerFetchError
        ? ` (HTTP ${error.status}${error.diagnosticCode ? ` · ${error.diagnosticCode}` : ""})`
        : "";
    return {
      ok: false,
      message: `${error instanceof Error ? error.message : "Não foi possível registrar a movimentação."}${status}`,
    };
  }
}
