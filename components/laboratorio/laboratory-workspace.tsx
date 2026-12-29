"use client";

import { useMemo, useState, type FormEvent } from "react";
import { AnalysisForm } from "@/components/laboratorio/analysis-form";
import {
  SampleQueue,
  type SampleFilter,
} from "@/components/laboratorio/sample-queue";
import { SampleSummary } from "@/components/laboratorio/sample-summary";
import { SampleTimeline } from "@/components/laboratorio/sample-timeline";
import {
  MetricCard,
  PageHeading,
  Panel,
} from "@/components/plataforma/dashboard-ui";
import { type LaboratorySampleDTO } from "@/app/api/contracts";
import type { LaboratoryActionResult } from "@/app/(dashboard)/laboratorio/actions";

const finishedStatuses = ["CONCLUIDA", "INCONCLUSIVA"];

export function LaboratoryWorkspace({
  initialSamples = [],
  primaryColor,
  receiveSample,
  startSampleAnalysis,
  completeSampleAnalysis,
}: {
  initialSamples?: LaboratorySampleDTO[];
  primaryColor: string;
  receiveSample: (id: string) => Promise<LaboratoryActionResult>;
  startSampleAnalysis: (id: string) => Promise<LaboratoryActionResult>;
  completeSampleAnalysis: (
    id: string,
    result: "POSITIVO" | "NEGATIVO" | "INCONCLUSIVO",
    observation?: string,
  ) => Promise<LaboratoryActionResult>;
}) {
  const [samples, setSamples] = useState<LaboratorySampleDTO[]>(initialSamples);
  const [selectedId, setSelectedId] = useState(samples[0]?.id ?? "");
  const [filter, setFilter] = useState<SampleFilter>("PENDENTES");
  const selected =
    samples.find((sample) => sample.id === selectedId) ?? samples[0];

  const visibleSamples = useMemo(
    () =>
      samples.filter((sample) => {
        const finished = finishedStatuses.includes(sample.status);
        if (filter === "CONCLUIDAS") return finished;
        if (filter === "PENDENTES") return !finished;
        return true;
      }),
    [filter, samples],
  );

  const [isPending, setIsPending] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [feedbackError, setFeedbackError] = useState(false);
  const applyResult = (result: LaboratoryActionResult) => {
    setIsPending(false);
    setFeedbackError(!result.ok);
    setFeedback(result.ok ? "Operação registrada." : result.message);
    if (result.ok)
      setSamples((current) =>
        current.map((sample) =>
          sample.id === result.sample.id ? result.sample : sample,
        ),
      );
  };
  const receive = async () => {
    if (!selected) return;
    setIsPending(true);
    setFeedback("");
    applyResult(await receiveSample(selected.id));
  };
  const startAnalysis = async () => {
    if (!selected) return;
    setIsPending(true);
    setFeedback("");
    applyResult(await startSampleAnalysis(selected.id));
  };
  const saveResult = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selected) return;
    const data = new FormData(event.currentTarget);
    const conclusion = String(data.get("conclusion")) as
      | "POSITIVO"
      | "NEGATIVO"
      | "INCONCLUSIVO";
    setIsPending(true);
    setFeedback("");
    applyResult(
      await completeSampleAnalysis(
        selected.id,
        conclusion,
        String(data.get("notes") ?? ""),
      ),
    );
  };

  const pendingCount = samples.filter(
    (sample) => !finishedStatuses.includes(sample.status),
  ).length;
  const awaiting = samples.filter(
    (sample) => sample.status === "COLETADA",
  ).length;
  const positive = samples.filter(
    (sample) => sample.result?.conclusion === "POSITIVO",
  ).length;

  return (
    <div className="w-full min-w-0">
      <PageHeading
        eyebrow="Levantamento de índices"
        title="Laboratório entomológico"
        description="A fila e os indicadores refletem as amostras retornadas pela API municipal."
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Amostras"
          value={String(samples.length)}
          detail="Coletas vinculadas a imóveis"
        />
        <MetricCard
          label="A receber"
          value={String(awaiting)}
          detail="Ainda sob responsabilidade do campo"
        />
        <MetricCard
          label="Pendentes"
          value={String(pendingCount)}
          detail="Recebidas ou em análise"
        />
        <MetricCard
          label="Positivas"
          value={String(positive)}
          detail="Confirmação laboratorial registrada"
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(20rem,0.85fr)_minmax(0,1.5fr)]">
        <SampleQueue
          samples={visibleSamples}
          primaryColor={primaryColor}
          selectedId={selected?.id ?? ""}
          filter={filter}
          onFilterChange={setFilter}
          onSelect={setSelectedId}
        />
        {selected ? (
          <div className="space-y-5">
            <SampleSummary
              sample={selected}
              onReceive={receive}
              onStartAnalysis={startAnalysis}
              disabled={isPending}
            />
            <SampleTimeline sample={selected} />
            {(selected.status === "EM_ANALISE" || selected.result) && (
              <AnalysisForm
                key={`${selected.id}-${selected.result?.completedAt ?? "new"}`}
                sample={selected}
                onSubmit={saveResult}
                pending={isPending}
              />
            )}
          </div>
        ) : (
          <Panel
            title="Nenhuma amostra selecionada"
            description="O detalhe da coleta aparecerá aqui quando houver uma amostra no banco municipal."
          >
            <p className="text-sm text-slate-600">
              Ainda não há amostras registradas para esta prefeitura.
            </p>
          </Panel>
        )}
      </div>
      {feedback && (
        <p
          role={feedbackError ? "alert" : "status"}
          className={`mt-4 border p-3 text-sm ${feedbackError ? "border-red-200 bg-red-50 text-red-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}
        >
          {feedback}
        </p>
      )}
    </div>
  );
}
