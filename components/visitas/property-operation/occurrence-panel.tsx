import { AlertTriangle } from "lucide-react";
import { useState, type FormEvent } from "react";
import { OperationalSection } from "./shared";
import type { OccurrenceItem } from "./types";

export function OccurrencePanel({
  visitId,
  createOccurrence,
}: {
  visitId?: string;
  createOccurrence?: (
    visitId: string,
    input: {
      tipo: string;
      descricao: string;
      categoria: string;
      risco: "BAIXO" | "MEDIO" | "ALTO";
    },
  ) => Promise<{ ok: boolean; message?: string; data?: unknown }>;
}) {
  const [occurrences, setOccurrences] = useState<OccurrenceItem[]>([]);
  const [notice, setNotice] = useState("");
  const categories = [
    "Água parada",
    "Acúmulo de lixo",
    "Terreno sem manutenção",
    "Problema de saneamento",
    "Outro risco ambiental",
  ];
  async function addOccurrence(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const description = String(data.get("occurrenceDescription") ?? "").trim();
    const selectedCategories = data.getAll("occurrenceCategory").map(String);
    if (selectedCategories.length === 0) {
      setNotice("Selecione pelo menos uma categoria observada.");
      return;
    }
    if (!description) {
      setNotice("Descreva o risco observado.");
      return;
    }
    if (!visitId || !createOccurrence) {
      setNotice("Registre uma visita antes de adicionar uma ocorrência.");
      return;
    }
    const severity = String(data.get("occurrenceSeverity"));
    const risk =
      (
        { Rotina: "BAIXO", Atenção: "MEDIO", Urgente: "ALTO" } as Record<
          string,
          "BAIXO" | "MEDIO" | "ALTO"
        >
      )[severity] ?? "BAIXO";
    const saved: OccurrenceItem[] = [];
    for (const category of selectedCategories) {
      const result = await createOccurrence(visitId, {
        tipo: category,
        categoria: category,
        risco: risk,
        descricao: description,
      });
      if (!result.ok) {
        setOccurrences((current) => [...current, ...saved]);
        setNotice(
          saved.length > 0
            ? `${saved.length} ocorrência(s) registrada(s); falha ao salvar ${category}: ${result.message ?? "tente novamente"}`
            : (result.message ?? "Não foi possível registrar a ocorrência."),
        );
        return;
      }
      saved.push({
        id: `occurrence-${Date.now()}-${saved.length}`,
        category,
        severity,
        description,
        status: "REGISTRADA",
      });
    }
    setOccurrences((current) => [...current, ...saved]);
    form.reset();
    setNotice(`${saved.length} ocorrência(s) registrada(s) pela API.`);
  }
  return (
    <OperationalSection
      title="Ocorrências e riscos observados"
      description="Registre problemas que precisam de acompanhamento além da inspeção do imóvel."
    >
      <form onSubmit={addOccurrence} className="grid gap-3 sm:grid-cols-2">
        <fieldset className="text-xs font-semibold text-slate-700">
          <legend>Categoria(s) observada(s)</legend>
          <div className="mt-2 grid gap-2">
            {categories.map((category) => (
              <label
                key={category}
                className="flex items-center gap-2 font-normal"
              >
                <input
                  type="checkbox"
                  name="occurrenceCategory"
                  value={category}
                  className="h-4 w-4 accent-brand-primary"
                />
                {category}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="text-xs font-semibold text-slate-700">
          Prioridade observada
          <select
            name="occurrenceSeverity"
            className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-normal outline-none focus:border-brand-primary"
          >
            <option>Rotina</option>
            <option>Atenção</option>
            <option>Urgente</option>
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
          Descrição
          <textarea
            name="occurrenceDescription"
            rows={3}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3 text-sm font-normal outline-none focus:border-brand-primary"
            placeholder="Descreva o que foi observado sem incluir dados pessoais desnecessários."
          />
        </label>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <button
            type="submit"
            className="min-h-10 bg-brand-primary px-4 text-sm font-semibold text-brand-primary-contrast hover:bg-brand-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
          >
            Adicionar ocorrência
          </button>
          <p
            role="status"
            className="text-xs font-medium text-brand-primary-ink"
          >
            {notice}
          </p>
        </div>
      </form>
      {occurrences.length > 0 && (
        <ul className="mt-4 space-y-2 border-t border-slate-200 pt-4">
          {occurrences.map((item) => (
            <li
              key={item.id}
              className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-start sm:justify-between"
            >
              <div>
                <p className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <AlertTriangle
                    className="h-4 w-4 text-amber-700"
                    aria-hidden="true"
                  />
                  {item.category}
                </p>
                <p className="mt-1 text-xs leading-5 text-slate-600">
                  {item.description}
                </p>
              </div>
              <span className="shrink-0 bg-slate-200 px-2 py-1 text-xs font-semibold text-slate-700">
                {item.severity} · {item.status.toLocaleLowerCase("pt-BR")}
              </span>
            </li>
          ))}
        </ul>
      )}
    </OperationalSection>
  );
}
