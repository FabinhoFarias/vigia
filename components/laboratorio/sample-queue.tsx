import { Panel } from "@/components/plataforma/dashboard-ui";
import { SampleStatusBadge } from "@/components/laboratorio/status-badge";
import type { LaboratorySampleDTO } from "@/app/api/contracts";

export type SampleFilter = "PENDENTES" | "CONCLUIDAS" | "TODAS";

const filters: Array<{ id: SampleFilter; label: string }> = [
  { id: "PENDENTES", label: "Pendentes" },
  { id: "CONCLUIDAS", label: "Concluídas" },
  { id: "TODAS", label: "Todas" },
];

export function SampleQueue({
  samples,
  selectedId,
  filter,
  onFilterChange,
  onSelect,
}: {
  samples: LaboratorySampleDTO[];
  selectedId: string;
  filter: SampleFilter;
  onFilterChange: (filter: SampleFilter) => void;
  onSelect: (id: string) => void;
}) {
  return (
    <Panel
      title="Fila de amostras"
      description="Selecione uma coleta para conferir e processar."
    >
      <div className="-mx-5 -mt-5 mb-4 h-1 bg-brand-primary" />
      <div className="mb-4 grid grid-cols-3 border border-slate-300 bg-slate-50 p-1">
        {filters.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onFilterChange(item.id)}
            className={`min-h-9 px-2 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary ${filter === item.id ? "bg-brand-primary text-brand-primary-contrast" : "text-slate-600 hover:bg-brand-primary-soft"}`}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div className="max-h-[42rem] space-y-2 overflow-y-auto pr-1">
        {samples.length === 0 ? (
          <p className="border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600">
            Nenhuma amostra encontrada para este filtro.
          </p>
        ) : (
          samples.map((sample) => (
            <button
              key={sample.id}
              type="button"
              onClick={() => onSelect(sample.id)}
              className={`w-full border p-3 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary ${selectedId === sample.id ? "border-brand-primary bg-brand-primary-soft" : "border-slate-200 bg-white hover:border-slate-400"}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-sm text-slate-950">
                  {sample.code}
                </strong>
                <SampleStatusBadge status={sample.status} />
              </div>
              <p className="mt-2 text-xs text-slate-600">
                Qd. {sample.property.block} · {sample.property.street},{" "}
                {sample.property.number}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {sample.tubeCount} tubito(s) · depósito {sample.sourceDeposit}
              </p>
            </button>
          ))
        )}
      </div>
    </Panel>
  );
}
