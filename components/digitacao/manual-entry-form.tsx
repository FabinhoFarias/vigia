"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { Panel } from "@/components/plataforma/dashboard-ui";
import { FieldHelp } from "@/components/plataforma/field-help";

export interface ManualEntry {
  id: string;
  paperFormNumber: string;
  propertyId: string;
  agent: string;
  activityDate: string;
  access: string;
  deposits: number;
  tubes: number;
  sampleStart: number;
  sampleEnd: number;
  treated: boolean;
  notes: string;
  source: "PAPEL";
  transcribedAt: string;
  transcribedBy: string;
  cycleId: string;
  aceId: string;
  depositCounts: Record<string, number>;
}

const fieldClass =
  "mt-1 min-h-11 w-full rounded-[var(--radius-default)] border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-brand-primary";

export function ManualEntryForm({
  onSave,
  properties = [],
  aces = [],
  cycles = [],
}: {
  onSave: (
    entry: ManualEntry,
  ) => Promise<{ ok: boolean; message?: string; data?: unknown }>;
  properties?: unknown[];
  aces?: unknown[];
  cycles?: unknown[];
}) {
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const deposits = ["A1", "A2", "B", "C", "D1", "D2", "E"].reduce(
      (total, category) => total + Number(data.get(`deposit_${category}`)),
      0,
    );
    setPending(true);
    setError("");
    const entry: ManualEntry = {
      id: `paper-${Date.now()}`,
      paperFormNumber: String(data.get("paperFormNumber")),
      propertyId: String(data.get("propertyId")),
      agent: String(
        (form.elements.namedItem("aceId") as HTMLSelectElement | null)
          ?.selectedOptions[0]?.textContent ?? "ACE",
      ),
      activityDate: String(data.get("activityDate")),
      access: String(data.get("access")),
      deposits,
      tubes: Number(data.get("tubes")),
      sampleStart: Number(data.get("sampleStart")),
      sampleEnd: Number(data.get("sampleEnd")),
      treated: data.get("treated") === "SIM",
      notes: String(data.get("notes")),
      source: "PAPEL",
      transcribedAt: new Date().toISOString(),
      transcribedBy: "Ana Beatriz · Digitadora",
      cycleId: String(data.get("cycleId")),
      aceId: String(data.get("aceId")),
      depositCounts: Object.fromEntries(
        ["A1", "A2", "B", "C", "D1", "D2", "E"].map((category) => [
          category,
          Number(data.get(`deposit_${category}`) ?? 0),
        ]),
      ),
    };
    try {
      const result = await onSave(entry);
      if (!result.ok) {
        setError(result.message ?? "Não foi possível salvar a ficha.");
        return;
      }
      setSaved(true);
      form.reset();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível salvar a ficha.",
      );
    } finally {
      setPending(false);
    }
  };

  return (
    <Panel
      title="Digitar ficha preenchida em papel"
      description="A transcrição preserva a origem física e não se apresenta como registro feito pelo ACE no aplicativo."
    >
      <form
        onSubmit={submit}
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
      >
        <Field label="Número da ficha de papel">
          <input
            required
            name="paperFormNumber"
            placeholder="Ex.: F-2026-0042"
            className={fieldClass}
          />
        </Field>
        <Field label="ACE responsável pela ficha">
          <select required name="aceId" className={fieldClass}>
            {aces.map((rawAce) => {
              const ace = rawAce as Record<string, unknown>;
              return (
                <option key={String(ace.id)} value={String(ace.id)}>
                  {String(ace.nome ?? ace.name ?? ace.id)}
                </option>
              );
            })}
          </select>
        </Field>
        <Field label="Data da atividade">
          <input
            required
            name="activityDate"
            type="date"
            defaultValue="2026-11-06"
            className={fieldClass}
          />
        </Field>
        <Field label="Imóvel">
          <select required name="propertyId" className={fieldClass}>
            {properties.slice(0, 30).map((rawProperty) => {
              const property = rawProperty as Record<string, unknown>;
              return (
                <option key={String(property.id)} value={String(property.id)}>
                  Qd. {String(property.quarteirao ?? "")} ·{" "}
                  {String(property.logradouro ?? property.endereco ?? "")},{" "}
                  {String(property.numero ?? "")}
                </option>
              );
            })}
          </select>
        </Field>
        <Field label="Ciclo operacional">
          <select
            required
            name="cycleId"
            defaultValue={String(
              (
                cycles.find(
                  (rawCycle) =>
                    (rawCycle as Record<string, unknown>).status === "ATIVO",
                ) as Record<string, unknown> | undefined
              )?.id ?? "",
            )}
            className={fieldClass}
          >
            {cycles.map((rawCycle) => {
              const cycle = rawCycle as Record<string, unknown>;
              return (
                <option key={String(cycle.id)} value={String(cycle.id)}>
                  {String(cycle.nome ?? cycle.id)} ·{" "}
                  {String(cycle.inicio ?? "")}
                </option>
              );
            })}
          </select>
        </Field>
        <Field label="Resultado do acesso">
          <select name="access" className={fieldClass}>
            <option value="REALIZADO">Realizado</option>
            <option value="FECHADO">Fechado</option>
            <option value="RECUSA">Recusa</option>
          </select>
        </Field>
        <Field label="Origem do registro">
          <input
            readOnly
            value="Papel · transcrição assistida"
            className={`${fieldClass} bg-slate-100 font-semibold`}
          />
        </Field>
        <fieldset className="rounded-lg border border-slate-200 p-4 sm:col-span-2 lg:col-span-3">
          <legend className="px-2 text-sm font-bold text-slate-900">
            Depósitos inspecionados
          </legend>
          <div className="grid grid-cols-4 gap-3 sm:grid-cols-7">
            {["A1", "A2", "B", "C", "D1", "D2", "E"].map((category) => (
              <Field key={category} label={category}>
                <input
                  name={`deposit_${category}`}
                  type="number"
                  min="0"
                  defaultValue="0"
                  className={fieldClass}
                />
              </Field>
            ))}
          </div>
        </fieldset>
        <fieldset className="grid gap-4 rounded-lg border border-slate-200 p-4 sm:col-span-2 sm:grid-cols-2 lg:col-span-3 lg:grid-cols-4">
          <legend className="px-2 text-sm font-bold text-slate-900">
            Amostra e tratamento
          </legend>
          <Field label="Nº da amostra inicial">
            <input
              name="sampleStart"
              type="number"
              min="0"
              defaultValue="0"
              className={fieldClass}
            />
          </Field>
          <Field label="Nº da amostra final">
            <input
              name="sampleEnd"
              type="number"
              min="0"
              defaultValue="0"
              className={fieldClass}
            />
          </Field>
          <Field label="Quantidade de tubitos">
            <input
              name="tubes"
              type="number"
              min="0"
              defaultValue="0"
              className={fieldClass}
            />
          </Field>
          <Field label="Imóvel tratado">
            <select name="treated" defaultValue="NAO" className={fieldClass}>
              <option value="NAO">Não</option>
              <option value="SIM">Sim</option>
            </select>
          </Field>
        </fieldset>
        <label className="text-xs font-semibold text-slate-700 sm:col-span-2 lg:col-span-3">
          <FieldHelp label="Observações transcritas da ficha" />
          <textarea name="notes" rows={3} className={`${fieldClass} py-2`} />
        </label>
        <label className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs leading-5 text-amber-950 sm:col-span-2 lg:col-span-3">
          <input required type="checkbox" className="mt-1" />
          <span>
            Confirmo que conferi a ficha física e que os dados correspondem ao
            documento entregue pelo ACE.
          </span>
        </label>
        <div className="flex justify-center sm:col-span-2 lg:col-span-3">
          <button
            type="submit"
            disabled={pending}
            className="min-h-11 rounded-lg bg-brand-primary px-6 text-sm font-semibold text-brand-primary-contrast hover:bg-brand-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
          >
            {pending ? "Salvando ficha…" : "Salvar transcrição da ficha"}
          </button>
        </div>
        {error && (
          <p
            role="alert"
            className="text-sm text-red-700 sm:col-span-2 lg:col-span-3"
          >
            {error}
          </p>
        )}
        {saved && (
          <p
            role="status"
            className="text-sm text-brand-primary-ink sm:col-span-2 lg:col-span-3"
          >
            Ficha manual registrada pela API.
          </p>
        )}
        {saved && (
          <p
            role="status"
            className="text-center text-sm font-semibold text-brand-primary-ink sm:col-span-2 lg:col-span-3"
          >
            Ficha transcrita com origem PAPEL e trilha de responsabilidade.
          </p>
        )}
      </form>
    </Panel>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="text-xs font-semibold text-slate-700">
      <FieldHelp label={label} />
      {children}
    </label>
  );
}
