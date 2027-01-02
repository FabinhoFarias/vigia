"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  MetricCard,
  PageHeading,
  Panel,
} from "@/components/plataforma/dashboard-ui";
import type { SanitationPointDTO } from "@/app/api/contracts";
import type { SanitationResult } from "@/app/(dashboard)/saneamento/actions";

type SanitationStatus = "ABERTO" | "EM_TRATATIVA" | "RESOLVIDO";

const labels: Record<SanitationStatus, string> = {
  ABERTO: "Aberto",
  EM_TRATATIVA: "Em tratativa",
  RESOLVIDO: "Resolvido",
};

export function SanitationWorkspace({
  apiData,
  territories,
  createOccurrence,
}: {
  apiData?: unknown;
  territories: Array<{ id: string; nome?: string; name?: string }>;
  createOccurrence: (input: {
    tipo: string;
    endereco: string;
    territorioId: string;
    responsavel: string;
    prazo: string;
    observacoes?: string;
    risco?: "BAIXO" | "MEDIO" | "ALTO";
  }) => Promise<SanitationResult<SanitationPointDTO[]>>;
}) {
  const apiPoints = Array.isArray(apiData) ? apiData : [];
  const [points, setPoints] = useState(() =>
    apiPoints.map((item, index) => {
      const row = item as Record<string, unknown>;
      return {
        id: String(row.id ?? `api-${index}`),
        type: String(row.type ?? row.tipo ?? "Ocorrência ambiental"),
        address: String(
          row.address ?? row.endereco ?? "Endereço não informado",
        ),
        neighborhood: String(row.neighborhood ?? row.bairro ?? ""),
        status: (row.status ?? "ABERTO") as SanitationStatus,
        agravos: Array.isArray(row.agravos) ? row.agravos.map(String) : [],
      };
    }),
  );
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [isError, setIsError] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setPending(true);
    setFeedback("");
    const result = await createOccurrence({
      tipo: String(form.get("tipo")),
      endereco: String(form.get("endereco")),
      territorioId: String(form.get("territorioId")),
      responsavel: String(form.get("responsavel")),
      prazo: String(form.get("prazo")),
      observacoes: String(form.get("observacoes") || "") || undefined,
      risco: String(form.get("risco")) as "BAIXO" | "MEDIO" | "ALTO",
    });
    setPending(false);
    setIsError(!result.ok);
    if (!result.ok) {
      setFeedback(result.message);
      return;
    }
    setPoints(
      result.data.map((item) => ({
        id: item.id,
        type: item.tipo,
        address: item.endereco,
        neighborhood: item.bairro,
        status: item.status,
        agravos: item.agravos ?? [],
      })),
    );
    setFeedback("Ocorrência registrada.");
    formElement.reset();
  }

  return (
    <div>
      <PageHeading
        eyebrow="Vigilância ambiental"
        title="Depósitos públicos e saneamento"
        description="Registre riscos ambientais, responsáveis e prazos para acompanhar a resolução junto aos setores municipais."
      />
      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <MetricCard
          label="Ocorrências"
          value={String(points.length)}
          detail="Pontos registrados"
        />
        <MetricCard
          label="Em tratativa"
          value={String(
            points.filter((point) => point.status === "EM_TRATATIVA").length,
          )}
          detail="Com responsável definido"
        />
        <MetricCard
          label="Resolvidas"
          value={String(
            points.filter((point) => point.status === "RESOLVIDO").length,
          )}
          detail="Com retorno registrado"
        />
      </div>
      <Panel
        title="Nova ocorrência ambiental"
        description="Informe o local e o território municipal responsável pelo acompanhamento."
        className="mb-5"
      >
        <form
          onSubmit={submit}
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          <label className="text-sm font-medium">
            Tipo
            <input
              name="tipo"
              required
              maxLength={120}
              className="mt-1 min-h-10 w-full rounded-[var(--radius-default)] border border-slate-300 px-3"
            />
          </label>
          <label className="text-sm font-medium">
            Endereço
            <input
              name="endereco"
              required
              maxLength={500}
              className="mt-1 min-h-10 w-full rounded-[var(--radius-default)] border border-slate-300 px-3"
            />
          </label>
          <label className="text-sm font-medium">
            Território
            <select
              name="territorioId"
              required
              defaultValue=""
              className="mt-1 min-h-10 w-full rounded-[var(--radius-default)] border border-slate-300 bg-white px-3"
            >
              <option value="" disabled>
                Selecione
              </option>
              {territories.map((territory) => (
                <option key={territory.id} value={territory.id}>
                  {territory.nome ?? territory.name ?? territory.id}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium">
            Responsável
            <input
              name="responsavel"
              required
              maxLength={160}
              className="mt-1 min-h-10 w-full rounded-[var(--radius-default)] border border-slate-300 px-3"
            />
          </label>
          <label className="text-sm font-medium">
            Prazo
            <input
              name="prazo"
              type="date"
              required
              className="mt-1 min-h-10 w-full rounded-[var(--radius-default)] border border-slate-300 px-3"
            />
          </label>
          <label className="text-sm font-medium">
            Risco
            <select
              name="risco"
              className="mt-1 min-h-10 w-full rounded-[var(--radius-default)] border border-slate-300 bg-white px-3"
            >
              <option value="BAIXO">Baixo</option>
              <option value="MEDIO">Médio</option>
              <option value="ALTO">Alto</option>
            </select>
          </label>
          <label className="text-sm font-medium sm:col-span-2 lg:col-span-3">
            Observações
            <textarea
              name="observacoes"
              maxLength={2000}
              rows={2}
              className="mt-1 w-full rounded-[var(--radius-default)] border border-slate-300 p-3"
            />
          </label>
          <button
            disabled={pending || territories.length === 0}
            className="min-h-10 rounded-[var(--radius-default)] bg-brand-primary px-4 font-semibold text-brand-primary-contrast disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
          >
            {pending ? "Salvando..." : "Registrar ocorrência"}
          </button>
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
        title="Pontos e problemas ambientais"
        description="Selecione um ponto estratégico para abrir sua ficha de agravos ambientais."
        className="mb-5"
      >
        {points.length === 0 ? (
          <p className="text-sm text-slate-600">
            Nenhum ponto ambiental foi localizado para esta prefeitura.
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {points.map((point) => (
              <Link
                key={point.id}
                href={`/saneamento/${encodeURIComponent(point.id)}`}
                className="group block rounded-lg border border-slate-200 bg-white p-4 transition hover:border-brand-primary hover:shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-semibold text-slate-950 group-hover:text-brand-primary">
                      {point.type}
                    </h3>
                    <p className="mt-1 text-sm text-slate-600">
                      {point.address}
                    </p>
                    <p className="text-xs text-slate-500">
                      {point.neighborhood}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-1 text-xs font-bold ${point.status === "RESOLVIDO" ? "bg-brand-primary-soft text-brand-primary-ink" : point.status === "EM_TRATATIVA" ? "bg-amber-100 text-amber-900" : "bg-red-100 text-red-900"}`}
                  >
                    {labels[point.status]}
                  </span>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  {point.agravos.slice(0, 3).map((agravo) => (
                    <span
                      key={agravo}
                      className="rounded-full bg-slate-100 px-2 py-1 text-[11px] text-slate-600"
                    >
                      {agravo}
                    </span>
                  ))}
                  {point.agravos.length > 3 && (
                    <span className="text-[11px] text-slate-500">
                      +{point.agravos.length - 3}
                    </span>
                  )}
                </div>
                <span className="mt-4 block text-xs font-semibold text-brand-primary">
                  Abrir ficha →
                </span>
              </Link>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
