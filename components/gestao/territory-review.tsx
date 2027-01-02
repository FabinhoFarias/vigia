"use client";
import { useState } from "react";
import { Search } from "lucide-react";
import {
  MetricCard,
  PageHeading,
  Panel,
} from "@/components/plataforma/dashboard-ui";
import { FieldHelp } from "@/components/plataforma/field-help";
import type { TerritoryReviewItemDTO } from "@/app/api/contracts";

export interface TerritoryReviewAce {
  id: string;
  name: string;
  lastSync?: string;
}

export interface TerritoryReviewBlock {
  id: string;
  number: number;
  neighborhood: string;
  territoryId: string;
  zone: string;
  properties: number;
}

type SaveAssignment = (input: {
  quarteiraoId: string;
  aceId: string | null;
  cicloId: string;
}) => Promise<{ ok: boolean; message?: string }>;

export async function persistBlockAssignment({
  saveAssignment,
  input,
  previousAceId,
}: {
  saveAssignment: SaveAssignment;
  input: Parameters<SaveAssignment>[0];
  previousAceId: string;
}) {
  const result = await saveAssignment(input);
  return result.ok
    ? { ok: true as const, aceId: input.aceId ?? "", message: "Salvo pela API" }
    : {
        ok: false as const,
        aceId: previousAceId,
        message: result.message ?? "Falha ao salvar",
      };
}

export function toggleBlockConferenceState(
  current: Record<string, boolean>,
  blockId: string,
) {
  return { ...current, [blockId]: !current[blockId] };
}

export function formatTerritoryZone(zone: string) {
  return /rural/i.test(zone) ? "Zona rural" : "Zona urbana";
}

export function TerritoryReview({
  initialItems,
  aces,
  blocks,
  initialAssignments,
  cycleId,
  saveAssignment,
}: {
  initialItems: TerritoryReviewItemDTO[];
  aces: TerritoryReviewAce[];
  blocks: TerritoryReviewBlock[];
  initialAssignments: Record<string, string>;
  cycleId: string;
  saveAssignment: SaveAssignment;
}) {
  const [assignments, setAssignments] =
    useState<Record<string, string>>(initialAssignments);
  const [blockSearch, setBlockSearch] = useState("");
  const [savingBlockId, setSavingBlockId] = useState<string | null>(null);
  const [syncLabels, setSyncLabels] = useState<Record<string, string>>({});
  const filteredBlocks = blocks.filter((block) =>
    `${block.number} ${block.neighborhood}`
      .toLocaleLowerCase("pt-BR")
      .includes(blockSearch.toLocaleLowerCase("pt-BR")),
  );
  const [closedBlocks, setClosedBlocks] = useState<Record<string, boolean>>(
    () => {
      const initial: Record<string, boolean> = {};
      for (const block of blocks) {
        const blockItems = initialItems.filter(
          (item) =>
            item.block === block.number &&
            item.neighborhood.toLocaleLowerCase("pt-BR") ===
              block.neighborhood.toLocaleLowerCase("pt-BR"),
        );
        initial[block.id] =
          blockItems.length > 0 &&
          blockItems.every((item) => item.status === "VALIDADO");
      }
      return initial;
    },
  );
  return (
    <div>
      <PageHeading
        eyebrow="Gestão territorial"
        title="Conferência territorial"
        description="Atribua quarteirões aos ACEs e acompanhe a conferência territorial por quarteirão."
      />
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <MetricCard
          label="Registros analisados"
          value={String(initialItems.length)}
          detail="Imóveis no recorte demonstrativo"
        />
        <MetricCard
          label="Divergências"
          value={String(
            initialItems.filter((item) => item.status === "DIVERGENCIA").length,
          )}
          detail="Exigem revisão do cadastro"
        />
        <MetricCard
          label="Para conferir"
          value={String(
            initialItems.filter((item) => item.status === "CONFERIR").length,
          )}
          detail="Sem validação definitiva"
        />
      </div>
      <Panel
        title="Atribuição de quarteirões aos ACEs"
        description="Atribua cada quarteirão do ciclo a um ACE e acompanhe a conferência territorial."
      >
        <div className="relative mb-4">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
          />
          <input
            value={blockSearch}
            onChange={(event) => setBlockSearch(event.target.value)}
            placeholder="Buscar número do quarteirão ou bairro"
            aria-label="Buscar quarteirão por número ou bairro"
            className="min-h-10 w-full rounded-[var(--radius-default)] border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-brand-primary"
          />
        </div>
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {filteredBlocks.map((block) => {
            const aceId = assignments[block.id] ?? "";
            const assignedAce = aces.find((ace) => ace.id === aceId);
            const isSaving = savingBlockId === block.id;
            const isClosed = closedBlocks[block.id] ?? false;
            return (
              <article
                key={block.id}
                className="min-w-0 rounded-lg border border-slate-200 p-4"
              >
                <header className="mb-4 flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="font-semibold text-slate-900">
                      Quarteirão {block.number}
                    </h3>
                    <p className="mt-1 text-sm text-slate-600">
                      {block.neighborhood} · {formatTerritoryZone(block.zone)}
                    </p>
                  </div>
                  <span className="text-xs text-slate-500">
                    {block.properties} imóveis previstos
                  </span>
                </header>
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <div className="min-w-0">
                    <label
                      htmlFor={`ace-${block.id}`}
                      className="mb-1 block text-xs font-semibold text-slate-600"
                    >
                      <FieldHelp label="ACE responsável" />
                    </label>
                    <select
                      value={aceId}
                      id={`ace-${block.id}`}
                      aria-label={`Selecionar ACE do quarteirão ${block.number}`}
                      disabled={isSaving}
                      onChange={(event) => {
                        const nextAceId = event.target.value;
                        const previousAceId = assignments[block.id] ?? "";
                        setAssignments((current) => ({
                          ...current,
                          [block.id]: nextAceId,
                        }));
                        setSavingBlockId(block.id);
                        setSyncLabels((current) => ({
                          ...current,
                          [block.id]: "Salvando atribuição…",
                        }));
                        void persistBlockAssignment({
                          saveAssignment,
                          input: {
                            quarteiraoId: block.id,
                            aceId: nextAceId || null,
                            cicloId: cycleId,
                          },
                          previousAceId,
                        })
                          .then((result) => {
                            setAssignments((current) => ({
                              ...current,
                              [block.id]: result.aceId,
                            }));
                            setSyncLabels((current) => ({
                              ...current,
                              [block.id]: result.message,
                            }));
                          })
                          .catch((error: unknown) => {
                            setAssignments((current) => ({
                              ...current,
                              [block.id]: previousAceId,
                            }));
                            setSyncLabels((current) => ({
                              ...current,
                              [block.id]:
                                error instanceof Error
                                  ? error.message
                                  : "Falha ao salvar",
                            }));
                          })
                          .finally(() =>
                            setSavingBlockId((current) =>
                              current === block.id ? null : current,
                            ),
                          );
                      }}
                      className="h-10 w-full min-w-0 cursor-pointer rounded-[var(--radius-default)] border border-brand-primary bg-white px-2 text-xs font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-brand-primary/20 disabled:cursor-wait disabled:opacity-70"
                    >
                      <option value="">Sem atribuição</option>
                      {aces.map((ace) => (
                        <option key={ace.id} value={ace.id}>
                          {ace.name}
                        </option>
                      ))}
                    </select>
                    <span
                      aria-live="polite"
                      className={`mt-1 block text-[11px] text-slate-500 ${isSaving ? "animate-pulse text-brand-primary-ink" : ""}`}
                    >
                      {syncLabels[block.id] ??
                        (assignedAce?.lastSync
                          ? `Sincronizado ${assignedAce.lastSync}`
                          : "ACE ainda não sincronizou seu território")}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <div className="mb-1 text-xs font-semibold text-slate-600">
                      <FieldHelp label="Conferência territorial" />
                    </div>
                    <button
                      type="button"
                      aria-pressed={isClosed}
                      aria-label={`${isClosed ? "Reabrir" : "Concluir"} conferência do quarteirão ${block.number}`}
                      onClick={() =>
                        setClosedBlocks((current) =>
                          toggleBlockConferenceState(current, block.id),
                        )
                      }
                      className="inline-flex h-10 w-full items-center justify-center rounded-[var(--radius-default)] border border-slate-300 px-3 text-xs font-semibold hover:bg-slate-100"
                    >
                      {isClosed
                        ? "Reabrir conferência"
                        : "Concluir conferência"}
                    </button>
                    <span className="mt-1 block text-xs text-slate-500">
                      {isClosed
                        ? "Conferência concluída"
                        : "Conferência aberta"}
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </Panel>
    </div>
  );
}
