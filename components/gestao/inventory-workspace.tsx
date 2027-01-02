"use client";

import { useState, type FormEvent } from "react";
import {
  MetricCard,
  PageHeading,
  Panel,
} from "@/components/plataforma/dashboard-ui";
import type { StockMutationResult } from "@/app/(dashboard)/estoque/actions";

type StockItem = {
  id: string;
  name: string;
  unit: string;
  category: string;
  balance: number;
  minimum: number;
  consumed: number;
};

function mapProducts(value: unknown): StockItem[] {
  if (!Array.isArray(value)) return [];
  return value.map((item, index) => {
    const row = item as Record<string, unknown>;
    return {
      id: String(row.id ?? `api-${index}`),
      name: String(row.name ?? row.nome ?? "Item de estoque"),
      unit: String(row.unit ?? row.unidade ?? "unidade"),
      category: String(row.category ?? row.categoria ?? "APOIO"),
      balance: Number(row.balance ?? row.saldo ?? 0),
      minimum: Number(row.minimum ?? row.minimo ?? 0),
      consumed: Number(row.consumed ?? row.consumo ?? 0),
    };
  });
}

export function InventoryWorkspace({
  apiData,
  recordMovement,
}: {
  apiData?:
    | { stock?: unknown; movements?: unknown; consumption?: unknown }
    | unknown[];
  recordMovement: (input: {
    produtoId: string;
    tipo: "ENTRADA" | "SAIDA" | "AJUSTE";
    quantidade: number;
    data?: string;
    observacao?: string;
  }) => Promise<StockMutationResult>;
}) {
  const initial = Array.isArray(apiData)
    ? apiData
    : (apiData as { stock?: unknown[] } | undefined)?.stock;
  const [items, setItems] = useState(() => mapProducts(initial));
  const [movements, setMovements] = useState<unknown[]>(
    () => (apiData as { movements?: unknown[] } | undefined)?.movements ?? [],
  );
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [isError, setIsError] = useState(false);
  const low = items.filter((item) => item.balance < item.minimum).length;

  async function submitMovement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const quantity = Number(form.get("quantity"));
    const movementType = String(form.get("kind")) as
      | "ENTRADA"
      | "SAIDA"
      | "AJUSTE";
    if (!Number.isFinite(quantity) || quantity <= 0) {
      setFeedback(
        movementType === "AJUSTE"
          ? "Informe um novo saldo maior que zero."
          : "Informe uma quantidade maior que zero.",
      );
      setIsError(true);
      return;
    }
    setPending(true);
    setFeedback("");
    const result = await recordMovement({
      produtoId: String(form.get("productId")),
      tipo: movementType,
      quantidade: quantity,
      data: String(form.get("date") || "") || undefined,
      observacao: String(form.get("observation") || "") || undefined,
    });
    setPending(false);
    setIsError(!result.ok);
    if (!result.ok) {
      setFeedback(result.message);
      return;
    }
    setItems(mapProducts(result.stock));
    setMovements(result.movements);
    setFeedback("Movimentação registrada e saldo atualizado.");
    formElement.reset();
  }

  return (
    <div>
      <PageHeading
        eyebrow="Gestão de insumos"
        title="Estoque de campo"
        description="Acompanhe saldo, consumo e alertas dos materiais utilizados nas visitas de endemias."
      />
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <MetricCard
          label="Itens cadastrados"
          value={String(items.length)}
          detail="Catálogo municipal"
        />
        <MetricCard
          label="Alertas de estoque"
          value={String(low)}
          detail="Abaixo do mínimo configurado"
        />
        <MetricCard
          label="Consumo no ciclo"
          value={String(items.reduce((sum, item) => sum + item.consumed, 0))}
          detail="Unidades acumuladas"
        />
      </div>
      <Panel
        title="Registrar movimentação"
        description="Entradas, saídas e ajustes são gravados no estoque municipal."
        className="mb-5"
      >
        <form
          onSubmit={submitMovement}
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5"
        >
          <label className="text-sm font-medium">
            Produto
            <select
              name="productId"
              required
              className="mt-1 min-h-10 w-full rounded-[var(--radius-default)] border border-slate-300 bg-white px-3"
            >
              <option value="">Selecione</option>
              {items.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium">
            Tipo
            <select
              name="kind"
              className="mt-1 min-h-10 w-full rounded-[var(--radius-default)] border border-slate-300 bg-white px-3"
            >
              <option value="ENTRADA">Entrada</option>
              <option value="SAIDA">Saída</option>
              <option value="AJUSTE">Ajuste</option>
            </select>
          </label>
          <label className="text-sm font-medium">
            Quantidade (ajuste: novo saldo final)
            <input
              name="quantity"
              type="number"
              min="0.01"
              step="any"
              required
              className="mt-1 min-h-10 w-full rounded-[var(--radius-default)] border border-slate-300 px-3"
            />
          </label>
          <label className="text-sm font-medium">
            Data
            <input
              name="date"
              type="date"
              className="mt-1 min-h-10 w-full rounded-[var(--radius-default)] border border-slate-300 px-3"
            />
          </label>
          <button
            type="submit"
            disabled={pending || items.length === 0}
            className="self-end min-h-10 rounded-[var(--radius-default)] bg-brand-primary px-4 font-semibold text-brand-primary-contrast disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
          >
            {pending ? "Salvando..." : "Registrar"}
          </button>
          <label className="text-sm font-medium sm:col-span-2 lg:col-span-5">
            Observação
            <input
              name="observation"
              maxLength={1000}
              className="mt-1 min-h-10 w-full rounded-[var(--radius-default)] border border-slate-300 px-3"
            />
          </label>
        </form>
        {feedback && (
          <p
            role={isError ? "alert" : "status"}
            className={`mt-3 text-sm ${isError ? "text-red-700" : "text-brand-primary-ink"}`}
          >
            {feedback}
          </p>
        )}
      </Panel>
      <Panel
        title="Saldo e consumo"
        description="Saldos exibidos refletem as movimentações confirmadas pela API."
        className="mb-5"
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="p-3">Produto</th>
                <th className="p-3">Unidade</th>
                <th className="p-3">Categoria</th>
                <th className="p-3 text-right">Saldo</th>
                <th className="p-3 text-right">Mínimo</th>
                <th className="p-3 text-right">Consumo</th>
                <th className="p-3">Situação</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className="border-b border-slate-100">
                  <td className="p-3 font-semibold">{item.name}</td>
                  <td className="p-3 text-slate-600">{item.unit}</td>
                  <td className="p-3 text-slate-600">{item.category}</td>
                  <td className="p-3 text-right">{item.balance}</td>
                  <td className="p-3 text-right">{item.minimum}</td>
                  <td className="p-3 text-right">{item.consumed}</td>
                  <td className="p-3">
                    <span
                      className={`rounded-lg px-2 py-1 text-xs font-bold ${item.balance < item.minimum ? "bg-red-100 text-red-900" : "bg-brand-primary-soft text-brand-primary-ink"}`}
                    >
                      {item.balance < item.minimum ? "Repor" : "Regular"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      <Panel
        title="Histórico de movimentações"
        description="Registros retornados pela API após cada movimentação."
        className="mb-5"
      >
        {movements.length === 0 ? (
          <p className="text-sm text-slate-600">
            Nenhuma movimentação registrada.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {movements.slice(0, 20).map((entry, index) => {
              const row = entry as Record<string, unknown>;
              return (
                <li
                  key={String(row.id ?? index)}
                  className="flex flex-wrap justify-between gap-2 py-3 text-sm"
                >
                  <span className="font-medium">
                    {String(
                      row.produtoNome ??
                        row.nomeProduto ??
                        row.produto_id ??
                        row.produtoId ??
                        "Produto",
                    )}
                  </span>
                  <span className="text-slate-600">
                    {String(row.tipo ?? "Movimentação")} ·{" "}
                    {String(row.quantidade ?? "")} ·{" "}
                    {String(row.data ?? row.criadoEm ?? "")}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}
