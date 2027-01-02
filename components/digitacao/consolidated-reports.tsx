"use client";

import { useState } from "react";
import { MetricCard, Panel } from "@/components/plataforma/dashboard-ui";
import {
  createReportReviewState,
  reportReturnReasons,
  transitionReportReview,
  type ReportReviewContext,
  type ReportReviewStatus,
  type ReportReturnReason,
} from "@/components/digitacao/report-review-state";
import {
  defaultReportReferenceParts,
  formatReportReference,
  type ConsolidationPeriod,
  type ReportReferenceParts,
} from "@/components/digitacao/report-reference";

export type { ConsolidationPeriod } from "@/components/digitacao/report-reference";

type ReportData = {
  visitas?: number;
  concluidas?: number;
  recusas?: number;
  fechados?: number;
  retornos?: number;
  cobertura?: number;
  dias?: Array<{
    data: string;
    visitas: number;
    concluidas?: number;
    recusas?: number;
    fechados?: number;
  }>;
  totals?: {
    properties?: number;
    inspectedDeposits?: number;
    samples?: number;
    treated?: number;
  };
  generatedAt?: string;
  generationId?: string;
  templateVersion?: string;
};

const referenceDefaults: Record<ConsolidationPeriod, ReportReferenceParts> = {
  SEMANA: defaultReportReferenceParts,
  MES: defaultReportReferenceParts,
  CICLO: defaultReportReferenceParts,
  SEMANA_EPIDEMIOLOGICA: defaultReportReferenceParts,
};

const monthOptions = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

const fieldClass =
  "mt-1 min-h-11 w-full rounded-[var(--radius-default)] border border-slate-300 bg-white px-3 text-sm text-slate-900";

export function ConsolidatedReports({
  initialReport,
  initialUnavailable = false,
  aces,
  reviewer = "Gestor (simulado)",
  onGenerate,
}: {
  initialReport?: unknown;
  initialUnavailable?: boolean;
  aces: unknown[];
  reviewer?: string;
  onGenerate: (
    period: ConsolidationPeriod,
    reference: string,
    aceId: string,
  ) => Promise<unknown>;
}) {
  const [period, setPeriod] = useState<ConsolidationPeriod>("SEMANA");
  const [referenceParts, setReferenceParts] = useState<ReportReferenceParts>(
    referenceDefaults.SEMANA,
  );
  const [aceId, setAceId] = useState("");
  const [report, setReport] = useState<ReportData>(() =>
    normalizeReport(initialReport),
  );
  const [review, setReview] = useState(() => {
    const initial = normalizeReport(initialReport);
    return createReportReviewState(
      makeReviewContext(
        initial,
        "SEMANA",
        formatReportReference("SEMANA", referenceDefaults.SEMANA)!,
        "",
        aces,
        reviewer,
      ),
      initial.generatedAt || "Horário não informado",
    );
  });
  const [returnReason, setReturnReason] = useState<ReportReturnReason | "">("");
  const [returnObservation, setReturnObservation] = useState("");
  const [approvalJustification, setApprovalJustification] = useState("");
  const [selectedReviewAction, setSelectedReviewAction] = useState<
    "APROVAR" | "DEVOLVER" | ""
  >("");
  const [correctionNote, setCorrectionNote] = useState("");
  const [reopenJustification, setReopenJustification] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(
    initialUnavailable
      ? "Não foi possível carregar o relatório agora. Você pode tentar novamente usando o botão abaixo."
      : "",
  );

  const changePeriod = (next: ConsolidationPeriod) => {
    setPeriod(next);
    setReferenceParts(referenceDefaults[next]);
  };

  const generate = async () => {
    const reference = formatReportReference(period, referenceParts);
    if (!reference) {
      setError("Preencha uma referência válida para o período selecionado.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const nextReport = normalizeReport(
        await onGenerate(period, reference, aceId),
      );
      setReport(nextReport);
      setReview(
        createReportReviewState(
          makeReviewContext(
            nextReport,
            period,
            reference,
            aceId,
            aces,
            reviewer,
          ),
          nextReport.generatedAt || new Date().toISOString(),
        ),
      );
      setReturnReason("");
      setReturnObservation("");
      setApprovalJustification("");
      setSelectedReviewAction("");
      setCorrectionNote("");
      setReopenJustification("");
    } catch {
      setError(
        "Não foi possível consultar este relatório agora. Confira o período e tente novamente em instantes.",
      );
    } finally {
      setLoading(false);
    }
  };

  const applyReviewAction = (
    command:
      | {
          type: "DEVOLVER";
          reason: ReportReturnReason | "";
          observation: string;
        }
      | { type: "APROVAR"; justification: string }
      | { type: "REABRIR"; justification: string },
  ) => {
    const result = transitionReportReview(review, command);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError("");
    setReview(result.state);
    setSelectedReviewAction("");
  };

  const registerCorrection = async () => {
    const validation = transitionReportReview(review, {
      type: "CORRIGIR",
      note: correctionNote,
    });
    if (!validation.ok) {
      setError(validation.error);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const nextReport = normalizeReport(
        await onGenerate(
          review.context.period as ConsolidationPeriod,
          review.context.reference,
          review.context.aceId,
        ),
      );
      const nextContext = makeReviewContext(
        nextReport,
        review.context.period as ConsolidationPeriod,
        review.context.reference,
        review.context.aceId,
        aces,
        reviewer,
      );
      const result = transitionReportReview(
        review,
        { type: "CORRIGIR", note: correctionNote, context: nextContext },
        nextReport.generatedAt || new Date().toISOString(),
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setReport(nextReport);
      setReview(result.state);
      setCorrectionNote("");
    } catch {
      setError(
        "Não foi possível regerar o consolidado; a correção simulada não foi registrada. Tente novamente.",
      );
    } finally {
      setLoading(false);
    }
  };

  const totals = report.totals ?? {};
  const number = (value: number | undefined) =>
    value === undefined ? "—" : value.toLocaleString("pt-BR");

  return (
    <Panel
      title="Consolidados por período"
      description="Os indicadores e a rastreabilidade são retornados pela API a partir dos registros mockados."
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <label className="text-xs font-semibold text-slate-700">
          Tipo de período
          <select
            value={period}
            onChange={(event) =>
              changePeriod(event.target.value as ConsolidationPeriod)
            }
            className={fieldClass}
          >
            <option value="SEMANA">Semana</option>
            <option value="MES">Mês</option>
            <option value="CICLO">Ciclo bimestral</option>
            <option value="SEMANA_EPIDEMIOLOGICA">Semana epidemiológica</option>
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-700">
          Ano
          <input
            type="number"
            min={1900}
            max={2100}
            required
            value={referenceParts.year}
            onChange={(event) =>
              setReferenceParts((parts) => ({
                ...parts,
                year: event.target.value,
              }))
            }
            className={fieldClass}
          />
        </label>
        {period === "MES" ? (
          <label className="text-xs font-semibold text-slate-700">
            Mês
            <select
              value={referenceParts.month}
              onChange={(event) =>
                setReferenceParts((parts) => ({
                  ...parts,
                  month: event.target.value,
                }))
              }
              className={fieldClass}
            >
              {monthOptions.map((month, index) => (
                <option key={month} value={String(index + 1)}>
                  {month}
                </option>
              ))}
            </select>
          </label>
        ) : period === "CICLO" ? (
          <label className="text-xs font-semibold text-slate-700">
            Ciclo bimestral
            <select
              value={referenceParts.cycle}
              onChange={(event) =>
                setReferenceParts((parts) => ({
                  ...parts,
                  cycle: event.target.value,
                }))
              }
              className={fieldClass}
            >
              {Array.from({ length: 6 }, (_, index) => index + 1).map(
                (cycle) => (
                  <option key={cycle} value={String(cycle)}>
                    {cycle}º ciclo
                  </option>
                ),
              )}
            </select>
          </label>
        ) : (
          <label className="text-xs font-semibold text-slate-700">
            {period === "SEMANA" ? "Semana do ano" : "Semana epidemiológica"}
            <input
              type="number"
              min={1}
              max={53}
              required
              value={referenceParts.week}
              onChange={(event) =>
                setReferenceParts((parts) => ({
                  ...parts,
                  week: event.target.value,
                }))
              }
              className={fieldClass}
            />
          </label>
        )}
        <label className="text-xs font-semibold text-slate-700">
          ACE responsável
          <select
            value={aceId}
            onChange={(event) => setAceId(event.target.value)}
            className={fieldClass}
          >
            <option value="">Todos os ACEs</option>
            {aces.map((value) => {
              const ace =
                typeof value === "object" && value !== null
                  ? (value as { id?: string; nome?: string; name?: string })
                  : {};
              return ace.id ? (
                <option key={ace.id} value={ace.id}>
                  {ace.nome ?? ace.name ?? ace.id}
                </option>
              ) : null;
            })}
          </select>
        </label>
        <div className="flex items-end">
          <button
            type="button"
            disabled={loading}
            onClick={generate}
            className="min-h-11 w-full rounded-lg bg-brand-primary px-4 text-sm font-semibold text-brand-primary-contrast hover:bg-brand-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary disabled:opacity-60"
          >
            {loading ? "Consultando API…" : "Gerar consolidado"}
          </button>
        </div>
      </div>
      {error && (
        <p
          role="alert"
          className="mt-3 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800"
        >
          {error}
        </p>
      )}
      <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <MetricCard
          label="Visitas"
          value={number(report.visitas)}
          detail={`${number(report.concluidas)} concluídas`}
        />
        <MetricCard
          label="Imóveis com registro"
          value={number(totals.properties ?? report.visitas)}
          detail={`${number(report.recusas)} recusas · ${number(report.fechados)} fechados`}
        />
        <MetricCard
          label="Depósitos inspecionados"
          value={number(totals.inspectedDeposits)}
          detail="Somatório da ficha de visita"
        />
        <MetricCard
          label="Tubitos coletados"
          value={number(totals.samples)}
          detail={`${number(report.retornos)} retorno(s) registrados`}
        />
        <MetricCard
          label="Imóveis tratados"
          value={number(totals.treated)}
          detail={
            report.cobertura === undefined
              ? "No período consultado"
              : `${report.cobertura}% de cobertura`
          }
        />
      </div>
      {report.visitas === 0 && (
        <p className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
          Não encontramos visitas para esse período. Escolha outra data ou
          referência e consulte novamente.
        </p>
      )}
      {report.dias && report.dias.length > 0 && (
        <div className="mt-5 overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead className="bg-slate-100 text-xs uppercase text-slate-600">
              <tr>
                <th className="p-3">Data</th>
                <th className="p-3">Visitas</th>
                <th className="p-3">Concluídas</th>
                <th className="p-3">Recusas</th>
                <th className="p-3">Imóveis fechados</th>
              </tr>
            </thead>
            <tbody>
              {report.dias.map((day) => (
                <tr key={day.data} className="border-t border-slate-200">
                  <td className="p-3">{formatDate(day.data)}</td>
                  <td className="p-3">{number(day.visitas)}</td>
                  <td className="p-3">{number(day.concluidas)}</td>
                  <td className="p-3">{number(day.recusas)}</td>
                  <td className="p-3">{number(day.fechados)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <ReportReviewPanel
        review={review}
        loading={loading}
        selectedAction={selectedReviewAction}
        returnReason={returnReason}
        returnObservation={returnObservation}
        approvalJustification={approvalJustification}
        correctionNote={correctionNote}
        reopenJustification={reopenJustification}
        onActionChange={setSelectedReviewAction}
        onReturnReasonChange={setReturnReason}
        onReturnObservationChange={setReturnObservation}
        onApprovalJustificationChange={setApprovalJustification}
        onCorrectionNoteChange={setCorrectionNote}
        onReopenJustificationChange={setReopenJustification}
        onReturn={() =>
          applyReviewAction({
            type: "DEVOLVER",
            reason: returnReason,
            observation: returnObservation,
          })
        }
        onCorrection={registerCorrection}
        onApprove={() =>
          applyReviewAction({
            type: "APROVAR",
            justification: approvalJustification,
          })
        }
        onReopen={() =>
          applyReviewAction({
            type: "REABRIR",
            justification: reopenJustification,
          })
        }
      />
    </Panel>
  );
}

function makeReviewContext(
  report: ReportData,
  period: ConsolidationPeriod,
  reference: string,
  aceId: string,
  aces: unknown[],
  responsible: string,
): ReportReviewContext {
  const ace = aces.find((value) => {
    if (typeof value !== "object" || value === null) return false;
    return (value as { id?: string }).id === aceId;
  }) as { nome?: string; name?: string } | undefined;
  return {
    period,
    reference,
    aceId,
    aceLabel: aceId ? (ace?.nome ?? ace?.name ?? aceId) : "Todos os ACEs",
    generationId: report.generationId ?? "Não informado",
    generatedAt: report.generatedAt ?? "Não informado",
    templateVersion: report.templateVersion ?? "Não informado",
    responsible,
  };
}

const reviewStatusLabels: Record<ReportReviewStatus, string> = {
  EM_CONFERENCIA: "Em conferência",
  DEVOLVIDO: "Devolvido para correção",
  CORRIGIDO_SIMULADO: "Corrigido (simulação)",
  APROVADO_FECHADO: "Aprovado e fechado (simulação)",
};

function ReportReviewPanel({
  review,
  loading,
  selectedAction,
  returnReason,
  returnObservation,
  approvalJustification,
  correctionNote,
  reopenJustification,
  onActionChange,
  onReturnReasonChange,
  onReturnObservationChange,
  onApprovalJustificationChange,
  onCorrectionNoteChange,
  onReopenJustificationChange,
  onReturn,
  onCorrection,
  onApprove,
  onReopen,
}: {
  review: ReturnType<typeof createReportReviewState>;
  loading: boolean;
  selectedAction: "APROVAR" | "DEVOLVER" | "";
  returnReason: ReportReturnReason | "";
  returnObservation: string;
  approvalJustification: string;
  correctionNote: string;
  reopenJustification: string;
  onActionChange: (value: "APROVAR" | "DEVOLVER" | "") => void;
  onReturnReasonChange: (value: ReportReturnReason | "") => void;
  onReturnObservationChange: (value: string) => void;
  onApprovalJustificationChange: (value: string) => void;
  onCorrectionNoteChange: (value: string) => void;
  onReopenJustificationChange: (value: string) => void;
  onReturn: () => void;
  onCorrection: () => void;
  onApprove: () => void;
  onReopen: () => void;
}) {
  const canReturn =
    review.context.generationId !== "Não informado" &&
    (review.status === "EM_CONFERENCIA" ||
      review.status === "CORRIGIDO_SIMULADO");
  const canApprove =
    review.context.generationId !== "Não informado" &&
    (review.status === "EM_CONFERENCIA" ||
      review.status === "CORRIGIDO_SIMULADO");

  return (
    <section className="mt-6 space-y-5 rounded-lg border border-slate-200 bg-white p-4 sm:p-5">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div className="min-w-0">
          <h3 className="text-base font-bold text-slate-950">
            Conferência e fechamento
          </h3>
          <p className="mt-1 max-w-3xl text-sm leading-5 text-slate-600">
            Registre a revisão deste recorte. Correção, aprovação e reabertura
            ficam simuladas nesta sessão.
          </p>
        </div>
        <span
          aria-live="polite"
          className="shrink-0 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-bold text-blue-900"
        >
          {reviewStatusLabels[review.status]}
        </span>
      </header>

      {review.context.generationId === "Não informado" && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          Gere um consolidado com identificador para habilitar a conferência
          deste recorte.
        </p>
      )}

      {(canReturn || canApprove) && (
        <div className="space-y-4 border-t border-slate-200 pt-4">
          <div>
            <h4 className="text-sm font-bold text-slate-900">
              Ação para este relatório
            </h4>
            <p className="mt-1 text-xs text-slate-600">
              Escolha uma decisão. Os campos para registrar o motivo aparecem
              abaixo.
            </p>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {canApprove && (
              <button
                type="button"
                aria-pressed={selectedAction === "APROVAR"}
                onClick={() =>
                  onActionChange(selectedAction === "APROVAR" ? "" : "APROVAR")
                }
                className={`rounded-lg min-h-11 border px-4 text-sm font-semibold ${
                  selectedAction === "APROVAR"
                    ? "border-brand-primary bg-brand-primary text-brand-primary-contrast"
                    : "border-brand-primary bg-white text-brand-primary hover:bg-brand-primary-soft"
                }`}
              >
                Aprovar e fechar relatório
              </button>
            )}
            {canReturn && (
              <button
                type="button"
                aria-pressed={selectedAction === "DEVOLVER"}
                onClick={() =>
                  onActionChange(
                    selectedAction === "DEVOLVER" ? "" : "DEVOLVER",
                  )
                }
                className={`rounded-lg min-h-11 border px-4 text-sm font-semibold ${
                  selectedAction === "DEVOLVER"
                    ? "border-amber-800 bg-amber-700 text-white"
                    : "border-amber-700 bg-white text-amber-900 hover:bg-amber-50"
                }`}
              >
                Devolver para correção
              </button>
            )}
          </div>

          {selectedAction === "DEVOLVER" && canReturn && (
            <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50/40 p-4">
              <label className="block text-xs font-semibold text-slate-700">
                Motivo da devolução
                <select
                  value={returnReason}
                  required
                  onChange={(event) =>
                    onReturnReasonChange(
                      event.target.value as ReportReturnReason | "",
                    )
                  }
                  className={fieldClass}
                >
                  <option value="">Selecione um motivo</option>
                  {reportReturnReasons.map((reason) => (
                    <option key={reason.value} value={reason.value}>
                      {reason.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Motivo detalhado / correção necessária
                <textarea
                  value={returnObservation}
                  required
                  onChange={(event) =>
                    onReturnObservationChange(event.target.value)
                  }
                  className={`${fieldClass} min-h-24 resize-y py-3`}
                  placeholder="Descreva a divergência e o que precisa ser corrigido."
                />
              </label>
              <button
                type="button"
                disabled={loading}
                onClick={onReturn}
                className="min-h-11 bg-amber-700 px-4 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-60"
              >
                Confirmar devolução
              </button>
            </div>
          )}

          {selectedAction === "APROVAR" && canApprove && (
            <div className="space-y-3 rounded-lg border border-brand-primary bg-brand-primary-soft p-4">
              <label className="block text-xs font-semibold text-slate-700">
                Justificativa da aprovação
                <textarea
                  value={approvalJustification}
                  required
                  onChange={(event) =>
                    onApprovalJustificationChange(event.target.value)
                  }
                  className={`${fieldClass} min-h-24 resize-y py-3`}
                  placeholder="Registre por que os dados e totais deste relatório foram aprovados."
                />
              </label>
              <button
                type="button"
                disabled={loading}
                onClick={onApprove}
                className="min-h-11 bg-brand-primary px-4 text-sm font-semibold text-brand-primary-contrast hover:bg-brand-primary-hover disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
              >
                Confirmar aprovação e fechar
              </button>
            </div>
          )}
        </div>
      )}

      {review.context.generationId !== "Não informado" &&
        review.status === "DEVOLVIDO" && (
          <article className="flex flex-col gap-3 rounded-lg border border-blue-200 bg-blue-50/40 p-4 sm:flex-row sm:items-end">
            <label className="min-w-0 flex-1 text-xs font-semibold text-slate-700">
              Nota da correção simulada
              <textarea
                value={correctionNote}
                required
                onChange={(event) => onCorrectionNoteChange(event.target.value)}
                className={`${fieldClass} min-h-24 resize-y py-3`}
                placeholder="Registre o ajuste feito antes de regerar o consolidado."
              />
            </label>
            <button
              type="button"
              disabled={loading}
              onClick={onCorrection}
              className="min-h-11 shrink-0 bg-brand-primary px-4 text-sm font-semibold text-brand-primary-contrast hover:bg-brand-primary-hover disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
            >
              {loading
                ? "Regenerando consolidado…"
                : "Registrar correção simulada"}
            </button>
          </article>
        )}

      {review.context.generationId !== "Não informado" &&
        review.status === "APROVADO_FECHADO" && (
          <article className="rounded-lg border border-brand-primary bg-brand-primary-soft p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h4 className="font-semibold text-brand-primary-ink">
                  Relatório aprovado e fechado
                </h4>
                <p className="mt-1 text-sm text-brand-primary-ink">
                  Fechamento simulado por {review.context.responsible}.
                </p>
              </div>
              <span className="rounded-lg border border-brand-primary bg-white px-2 py-1 text-xs font-bold text-brand-primary-ink">
                APROVADO_FECHADO
              </span>
            </div>
            <div className="mt-4 flex flex-col gap-3 border-t border-brand-primary pt-4 sm:flex-row sm:items-end">
              <label className="min-w-0 flex-1 text-xs font-semibold text-slate-700">
                Justificativa para reabrir
                <textarea
                  value={reopenJustification}
                  required
                  onChange={(event) =>
                    onReopenJustificationChange(event.target.value)
                  }
                  className={`${fieldClass} min-h-20 resize-y py-3`}
                  placeholder="Explique por que a conferência precisa ser retomada."
                />
              </label>
              <button
                type="button"
                disabled={loading}
                onClick={onReopen}
                className="min-h-11 shrink-0 rounded-lg border border-brand-primary px-4 text-sm font-semibold text-brand-primary hover:bg-brand-primary-soft disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
              >
                Reabrir conferência
              </button>
            </div>
          </article>
        )}
    </section>
  );
}

function normalizeReport(value: unknown): ReportData {
  if (typeof value !== "object" || value === null) return {};
  const candidate = "data" in value ? value.data : value;
  return typeof candidate === "object" && candidate !== null
    ? (candidate as ReportData)
    : {};
}

function formatDate(value: string) {
  const [year, month, day] = value.split("-");
  return year && month && day ? `${day}/${month}/${year}` : value;
}
