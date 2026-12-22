"use client";

import { useState } from "react";
import {
  ManualEntryForm,
  type ManualEntry,
} from "@/components/digitacao/manual-entry-form";
import { PageHeading, Panel } from "@/components/plataforma/dashboard-ui";
import {
  formatMunicipalDateTime,
  municipalDateIso,
  municipalDateValue,
} from "@/app/shared/date-time";

export function ManualEntryWorkspace({
  apiData,
  saveManualEntry,
}: {
  apiData?: {
    properties?: unknown;
    aces?: unknown;
    cycles?: unknown;
    entries?: unknown;
  };
  saveManualEntry: (input: {
    imovelId: string;
    aceId: string;
    cicloId: string;
    dataAtividade: string;
    acesso: "REALIZADO" | "RECUSA" | "FECHADO";
    atividade: "LI_T";
    sequenciaNumero?: number;
    deposits: Record<string, number>;
    tubos: number;
    amostraInicial: number;
    amostraFinal: number;
    tratado: boolean;
    observacoes?: string;
  }) => Promise<{ ok: boolean; data?: unknown; message?: string }>;
}) {
  const properties = Array.isArray(apiData?.properties)
    ? apiData.properties
    : [];
  const aces = Array.isArray(apiData?.aces) ? apiData.aces : [];
  const cycles = Array.isArray(apiData?.cycles) ? apiData.cycles : [];
  const initialEntries: unknown[] = Array.isArray(apiData?.entries)
    ? apiData.entries
    : [];
  const [entries, setEntries] = useState<ManualEntry[]>(
    initialEntries.map((raw) => {
      const row = raw as Record<string, unknown>;
      const form =
        row.formulario && typeof row.formulario === "object"
          ? (row.formulario as Record<string, unknown>)
          : {};
      const access = String(row.acesso ?? "REALIZADO");
      const ACE = aces.find(
        (candidate) =>
          String((candidate as Record<string, unknown>).id) ===
          String(row.aceId),
      ) as Record<string, unknown> | undefined;
      const notes = String(form.observacoes ?? "");
      return {
        id: String(row.id ?? "manual-entry"),
        paperFormNumber: notes.split(" · ")[0] || "Ficha transcrita",
        propertyId: String(row.imovelId ?? ""),
        agent: String(ACE?.nome ?? ACE?.name ?? row.aceId ?? "ACE"),
        activityDate: String(row.dataAtividade ?? municipalDateIso()),
        access,
        deposits: 0,
        depositCounts: {},
        tubes: Number(form.quantidadeTubitos ?? 0),
        sampleStart: Number(form.amostraInicial ?? 0),
        sampleEnd: Number(form.amostraFinal ?? 0),
        treated: form.imovelTratado === "S",
        notes,
        source: "PAPEL" as const,
        transcribedAt: String(row.createdAt ?? ""),
        transcribedBy: String(row.registradoPorId ?? "Digitador"),
        cycleId: String(row.cicloId ?? ""),
        aceId: String(row.aceId ?? ""),
      };
    }),
  );
  return (
    <div className="min-w-0">
      <PageHeading
        eyebrow="Operação assistida"
        title="Digitação de fichas"
        description="Transcreva fichas físicas preservando a origem em papel, o ACE responsável e os dados da atividade."
      />
      <div className="space-y-5">
        <ManualEntryForm
          properties={properties}
          aces={aces}
          cycles={cycles}
          onSave={async (entry) => {
            const result = await saveManualEntry({
              imovelId: entry.propertyId,
              aceId: entry.aceId,
              cicloId: entry.cycleId,
              dataAtividade: entry.activityDate,
              acesso: entry.access as "REALIZADO" | "RECUSA" | "FECHADO",
              atividade: "LI_T",
              deposits: entry.depositCounts,
              tubos: entry.tubes,
              amostraInicial: entry.sampleStart,
              amostraFinal: entry.sampleEnd,
              tratado: entry.treated,
              observacoes: `${entry.paperFormNumber}${entry.notes ? ` · ${entry.notes}` : ""}`,
            });
            if (!result.ok) return result;
            setEntries((current) => [entry, ...current]);
            return result;
          }}
        />
        <Panel
          title="Fichas transcritas"
          description="Registros recebidos pela API mockada; o repositório demonstrativo permanece em memória."
        >
          {entries.length === 0 ? (
            <p className="text-sm text-slate-600">
              Nenhuma ficha transcrita neste município.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="bg-slate-100 text-xs uppercase text-slate-600">
                  <tr>
                    <th className="p-3">Ficha</th>
                    <th className="p-3">ACE</th>
                    <th className="p-3">Data</th>
                    <th className="p-3">Origem</th>
                    <th className="p-3">Digitador</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry) => (
                    <tr key={entry.id} className="border-t border-slate-200">
                      <td className="p-3 font-semibold">
                        {entry.paperFormNumber}
                      </td>
                      <td className="p-3">{entry.agent}</td>
                      <td className="p-3">
                        {formatMunicipalDateTime(
                          municipalDateValue(entry.activityDate),
                          { dateStyle: "short" },
                        )}
                      </td>
                      <td className="p-3">
                        <span className="bg-amber-100 px-2 py-1 text-xs font-bold text-amber-900">
                          PAPEL
                        </span>
                      </td>
                      <td className="p-3">{entry.transcribedBy}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
