import type { FormEvent, ReactNode } from "react";
import { Panel } from "@/components/plataforma/dashboard-ui";
import type { LaboratorySampleDTO } from "@/app/api/contracts";

const controlClass =
  "min-h-11 w-full border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-brand-primary";

export function AnalysisForm({
  sample,
  onSubmit,
  pending = false,
}: {
  sample: LaboratorySampleDTO;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  pending?: boolean;
}) {
  const result = sample.result;
  return (
    <Panel
      title="Resultado da análise"
      description="Registre a conclusão e a observação, conforme o contrato da API laboratorial."
    >
      <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Conclusão">
          <select
            name="conclusion"
            defaultValue={result?.conclusion ?? "POSITIVO"}
            className={controlClass}
          >
            <option value="POSITIVO">Positivo</option>
            <option value="NEGATIVO">Negativo</option>
            <option value="INCONCLUSIVO">Inconclusivo</option>
          </select>
        </Field>
        <Field label="Observações" wide>
          <textarea
            name="notes"
            rows={3}
            defaultValue={result?.notes ?? ""}
            className={`${controlClass} py-2`}
          />
        </Field>
        <div className="flex justify-center sm:col-span-2">
          <button
            type="submit"
            disabled={pending}
            className="min-h-11 bg-brand-primary px-6 text-sm font-semibold text-brand-primary-contrast hover:bg-brand-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary disabled:opacity-50"
          >
            {pending
              ? "Salvando..."
              : result
                ? "Atualizar resultado"
                : "Concluir análise"}
          </button>
        </div>
      </form>
    </Panel>
  );
}

function Field({
  label,
  children,
  wide = false,
}: {
  label: string;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <label className={wide ? "sm:col-span-2" : ""}>
      <span className="mb-1.5 block text-xs font-semibold text-slate-700">
        {label}
      </span>
      {children}
    </label>
  );
}
