"use client";

import type { SectorPropertyDTO } from "@/app/api/contracts";
import { AttachmentPanel } from "./property-operation/attachment-panel";
import { OccurrencePanel } from "./property-operation/occurrence-panel";
import { StrategicPointPanel } from "./property-operation/strategic-point-panel";
import { SyncPanel } from "./property-operation/sync-panel";
import { TimelinePanel } from "./property-operation/timeline-panel";
import type { DemoSyncStatus } from "./property-operation/types";
import { useState, type FormEvent } from "react";

export type { DemoSyncStatus } from "./property-operation/types";

export function PropertyOperationSupport({
  property,
  syncStatus,
  readOnly = false,
  visitId,
  cycleId,
  createOccurrence,
  createAttachment,
  createReturn,
  synchronize,
}: {
  property: SectorPropertyDTO;
  syncStatus: DemoSyncStatus;
  readOnly?: boolean;
  visitId?: string;
  cycleId?: string;
  createOccurrence?: (
    visitId: string,
    input: {
      tipo: string;
      descricao: string;
      categoria: string;
      risco: "BAIXO" | "MEDIO" | "ALTO";
    },
  ) => Promise<{ ok: boolean; message?: string; data?: unknown }>;
  createAttachment?: (
    visitId: string,
    input: {
      nome: string;
      tipoMime: "image/jpeg" | "image/png" | "image/webp";
      tamanhoBytes: number;
      descricao?: string;
    },
  ) => Promise<{ ok: boolean; message?: string }>;
  createReturn?: (input: {
    imovelId: string;
    cicloId: string;
    motivo: "RECUSA" | "FECHADO" | "RETORNO" | "OUTRO";
    observacao?: string;
    dataPrevista?: string;
    visitaId?: string;
  }) => Promise<{ ok: boolean; message?: string }>;
  synchronize?: (input: {
    operationUuid: string;
    tipo: string;
    entidade: string;
    registroId: string;
    cicloId: string;
    payload: Record<string, unknown>;
    status: "SINCRONIZADO";
  }) => Promise<{ ok: boolean; message?: string }>;
}) {
  const [returnMessage, setReturnMessage] = useState("");
  const [returnPending, setReturnPending] = useState(false);
  async function submitReturn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!cycleId || !createReturn) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setReturnPending(true);
    const result = await createReturn({
      imovelId: property.id,
      cicloId: cycleId,
      motivo: String(data.get("motivo")) as
        | "RECUSA"
        | "FECHADO"
        | "RETORNO"
        | "OUTRO",
      dataPrevista: String(data.get("dataPrevista") || ""),
      observacao: String(data.get("observacao") || ""),
      ...(visitId ? { visitaId: visitId } : {}),
    });
    setReturnPending(false);
    setReturnMessage(
      result.ok
        ? "Retorno agendado pela API."
        : (result.message ?? "Não foi possível agendar o retorno."),
    );
    if (result.ok) form.reset();
  }
  return (
    <div className="flex flex-col gap-4">
      <fieldset disabled={readOnly} className="contents">
        <div className="grid items-start gap-4 xl:grid-cols-2">
          {property.ultimaVisita && <TimelinePanel property={property} />}
          <SyncPanel
            status={syncStatus}
            visitId={visitId}
            cycleId={cycleId}
            synchronize={synchronize}
          />
        </div>
        <StrategicPointPanel property={property} />
        <OccurrencePanel
          visitId={visitId}
          createOccurrence={createOccurrence}
        />
        <AttachmentPanel
          propertyId={property.codigoLocal}
          visitId={visitId}
          createAttachment={createAttachment}
        />
        <section className="rounded-lg border border-slate-200 bg-white p-4">
          <h2 className="text-base font-bold text-slate-950">
            Agendar retorno
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            O retorno fica vinculado ao imóvel e ao ciclo selecionado.
          </p>
          <form
            onSubmit={submitReturn}
            className="mt-3 grid gap-3 sm:grid-cols-3"
          >
            <select
              name="motivo"
              required
              className="h-10 rounded-lg border border-slate-300 px-2 text-sm"
            >
              <option value="RETORNO">Retorno programado</option>
              <option value="RECUSA">Recusa</option>
              <option value="FECHADO">Imóvel fechado</option>
              <option value="OUTRO">Outro</option>
            </select>
            <input
              name="dataPrevista"
              type="date"
              className="h-10 rounded-lg border border-slate-300 px-2 text-sm"
            />
            <input
              name="observacao"
              maxLength={2000}
              placeholder="Observação opcional"
              className="h-10 rounded-lg border border-slate-300 px-2 text-sm"
            />
            <button
              disabled={returnPending || !createReturn}
              className="min-h-10 bg-brand-primary px-4 text-sm font-semibold text-brand-primary-contrast disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
            >
              {returnPending ? "Salvando…" : "Agendar retorno"}
            </button>
            {returnMessage && (
              <p role="status" className="self-center text-xs text-slate-700">
                {returnMessage}
              </p>
            )}
          </form>
        </section>
      </fieldset>
    </div>
  );
}
