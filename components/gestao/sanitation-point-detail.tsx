"use client";

import Link from "next/link";
import { ArrowLeft, CalendarDays, MapPin, UserRound } from "lucide-react";
import { useState } from "react";
import type { SanitationPointDTO } from "@/app/api/contracts";
import { PageHeading, Panel } from "@/components/plataforma/dashboard-ui";
import { useRouter } from "next/navigation";
import type { SanitationResult } from "@/app/(dashboard)/saneamento/actions";
import {
  formatMunicipalDateTime,
  municipalDateValue,
} from "@/app/shared/date-time";

const possibleAggravations = [
  "Água parada",
  "Recipiente sem vedação",
  "Pneus expostos",
  "Resíduos acumulados",
  "Terreno sem manutenção",
  "Canaleta obstruída",
  "Esgoto a céu aberto",
  "Outro risco ambiental",
];

const statusLabel: Record<string, string> = {
  ABERTO: "Aberto",
  EM_TRATATIVA: "Em tratativa",
  RESOLVIDO: "Resolvido",
};

function formatDate(value?: string) {
  if (!value) return "Não informado";
  const date = municipalDateValue(value);
  return Number.isNaN(date.getTime())
    ? value
    : formatMunicipalDateTime(date, { dateStyle: "short" });
}

export function SanitationPointDetail({
  point: initialPoint,
  updateStatus,
}: {
  point: SanitationPointDTO;
  updateStatus: (
    id: string,
    input: {
      status: "ABERTO" | "EM_TRATATIVA" | "RESOLVIDO";
      observacao?: string;
    },
  ) => Promise<SanitationResult<SanitationPointDTO[]>>;
}) {
  const router = useRouter();
  const [currentPoint, setCurrentPoint] = useState(initialPoint);
  const [statusChoice, setStatusChoice] = useState(
    initialPoint.status ?? "ABERTO",
  );
  const [observation, setObservation] = useState("");
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [isError, setIsError] = useState(false);
  async function saveStatus() {
    setPending(true);
    setFeedback("");
    const result = await updateStatus(currentPoint.id, {
      status: statusChoice,
      ...(observation.trim() ? { observacao: observation.trim() } : {}),
    });
    setPending(false);
    setIsError(!result.ok);
    if (!result.ok) {
      setFeedback(result.message);
      return;
    }
    const updated = result.data.find((item) => item.id === currentPoint.id);
    if (updated) {
      setCurrentPoint(updated);
      setStatusChoice(updated.status);
    }
    setObservation("");
    setFeedback("Situação atualizada.");
    router.refresh();
  }
  const point = currentPoint;
  const selectedAggravations = new Set(point.agravos ?? []);
  const status = point.status ?? "ABERTO";
  const history = point.historico ?? [];

  return (
    <div>
      <Link
        href="/saneamento"
        className="mb-4 inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-brand-primary hover:text-brand-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
      >
        <ArrowLeft aria-hidden="true" size={18} />
        Voltar aos pontos ambientais
      </Link>
      <PageHeading
        eyebrow="Vigilância ambiental · ficha do ponto"
        title={point.tipo ?? "Ponto ambiental"}
        description="Consulte o local, os agravos identificados e o acompanhamento deste ponto estratégico."
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]">
        <Panel
          title="Agravos identificados"
          description="Registro demonstrativo da vistoria deste ponto."
        >
          <div className="grid gap-3 sm:grid-cols-2">
            {possibleAggravations.map((aggravation) => {
              const checked = selectedAggravations.has(aggravation);
              return (
                <div
                  key={aggravation}
                  className={`flex min-h-12 items-center gap-3 rounded-lg border px-3 text-sm ${checked ? "border-amber-300 bg-amber-50 text-amber-950" : "border-slate-200 bg-white text-slate-500"}`}
                >
                  <span
                    aria-hidden="true"
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border text-xs font-bold ${checked ? "border-amber-700 bg-amber-700 text-white" : "border-slate-300 bg-white"}`}
                  >
                    {checked ? "✓" : ""}
                  </span>
                  <span>{aggravation}</span>
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-xs text-slate-500">
            Os itens destacados são os agravos registrados para este ponto.
          </p>
          <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-4">
            <h2 className="text-sm font-semibold text-slate-800">
              Observações da vistoria
            </h2>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">
              {point.observacoes ?? "Nenhuma observação registrada."}
            </p>
          </div>
        </Panel>

        <Panel title="Identificação do ponto">
          <dl className="grid gap-4 text-sm">
            <div className="flex items-start gap-3">
              <MapPin
                className="mt-0.5 shrink-0 text-slate-500"
                size={18}
                aria-hidden="true"
              />
              <div>
                <dt className="text-xs font-medium text-slate-500">Local</dt>
                <dd className="mt-1 font-semibold text-slate-900">
                  {point.endereco ?? "Endereço não informado"}
                </dd>
                <dd className="text-slate-600">
                  {point.bairro ?? "Território não informado"}
                </dd>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <UserRound
                className="mt-0.5 shrink-0 text-slate-500"
                size={18}
                aria-hidden="true"
              />
              <div>
                <dt className="text-xs font-medium text-slate-500">
                  Responsável
                </dt>
                <dd className="mt-1 font-semibold text-slate-900">
                  {point.responsavel ?? "Não definido"}
                </dd>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <CalendarDays
                className="mt-0.5 shrink-0 text-slate-500"
                size={18}
                aria-hidden="true"
              />
              <div>
                <dt className="text-xs font-medium text-slate-500">Prazo</dt>
                <dd className="mt-1 font-semibold text-slate-900">
                  {formatDate(point.prazo)}
                </dd>
              </div>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Situação</dt>
              <dd className="mt-1">
                <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                  {statusLabel[status] ?? status}
                </span>
              </dd>
            </div>
          </dl>
        </Panel>

        <Panel title="Atualizar acompanhamento">
          <div className="space-y-3">
            <label className="block text-sm font-medium">
              Situação
              <select
                value={statusChoice}
                onChange={(event) =>
                  setStatusChoice(event.target.value as typeof statusChoice)
                }
                className="mt-1 min-h-10 w-full border border-slate-300 bg-white px-3"
              >
                <option value="ABERTO">Aberto</option>
                <option value="EM_TRATATIVA">Em tratativa</option>
                <option value="RESOLVIDO">Resolvido</option>
              </select>
            </label>
            <label className="block text-sm font-medium">
              Observação da atualização
              <textarea
                value={observation}
                onChange={(event) => setObservation(event.target.value)}
                maxLength={1000}
                rows={3}
                className="mt-1 w-full border border-slate-300 p-3"
              />
            </label>
            <button
              type="button"
              onClick={saveStatus}
              disabled={pending}
              className="min-h-10 bg-brand-primary px-4 font-semibold text-brand-primary-contrast disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
            >
              {pending ? "Salvando..." : "Salvar atualização"}
            </button>
            {feedback && (
              <p
                role={isError ? "alert" : "status"}
                className={`text-sm ${isError ? "text-red-700" : "text-brand-primary-ink"}`}
              >
                {feedback}
              </p>
            )}
          </div>
        </Panel>
        <Panel title="Histórico do ponto" className="xl:col-span-2">
          {history.length === 0 ? (
            <p className="text-sm text-slate-600">
              Ainda não há atualizações registradas neste ponto.
            </p>
          ) : (
            <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {history.map((item, index) => (
                <li
                  key={`${item.em ?? "evento"}-${index}`}
                  className="rounded-lg border border-slate-200 bg-white p-3"
                >
                  <p className="text-sm font-semibold text-slate-900">
                    {statusLabel[item.status ?? ""] ??
                      item.status ??
                      "Atualização"}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {item.em
                      ? formatMunicipalDateTime(item.em)
                      : "Data não informada"}
                    {item.por ? ` · ${item.por}` : ""}
                  </p>
                  {item.observacao && (
                    <p className="mt-2 text-sm text-slate-600">
                      {item.observacao}
                    </p>
                  )}
                </li>
              ))}
            </ol>
          )}
        </Panel>
      </div>
    </div>
  );
}
