"use client";

import { useState, useTransition } from "react";
import {
  Building2,
  CheckCircle2,
  Clock3,
  Layers3,
  Palette,
  Save,
  Settings2,
} from "lucide-react";
import {
  MetricCard,
  PageHeading,
  Panel,
} from "@/components/plataforma/dashboard-ui";
import {
  type MunicipalWorkSchedule,
  type UpdateWorkScheduleResult,
} from "@/app/(dashboard)/configuracao-municipal/actions";

const workDays = [
  ["DOM", "Domingo"],
  ["SEG", "Segunda"],
  ["TER", "Terça"],
  ["QUA", "Quarta"],
  ["QUI", "Quinta"],
  ["SEX", "Sexta"],
  ["SAB", "Sábado"],
] as const;

type MunicipalConfigurationData = {
  origem?: string;
  municipalityId: string;
  municipio: string;
  ibgeCode: string;
  state: string;
  status: string;
  secretariats: Array<{ id: string; name: string }>;
  units: Array<{
    id: string;
    name: string;
    type: string;
    active: boolean;
    secretariaId: string;
  }>;
  modules: Array<{
    id: string;
    label: string;
    route: string;
    description: string;
    enabled: boolean;
  }>;
  branding: {
    shortName: string;
    primaryColor: string;
    secondaryColor: string;
    logoLabel: string;
  };
  parameters: {
    cycleDays: number;
    strategicInspectionDays: number;
    defaultZone: string;
    epidemiologicalWeekStart: string;
  } | null;
  catalogs: Array<{ name: string; version: string; items: number }>;
  territoryCount: number;
  productCount: number;
  residentPrivacy: MunicipalWorkSchedule | null;
};

const fieldClass =
  "mt-1 h-10 w-full border border-slate-300 bg-white px-3 text-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100";

export function MunicipalConfiguration({
  apiData,
  updateWorkScheduleAction,
}: {
  apiData?: unknown;
  updateWorkScheduleAction: (
    configuration: MunicipalWorkSchedule,
  ) => Promise<UpdateWorkScheduleResult>;
}) {
  const source =
    apiData && typeof apiData === "object"
      ? (apiData as MunicipalConfigurationData)
      : null;
  const [configuration, setConfiguration] = useState(source);
  const [notice, setNotice] = useState("");
  const [workSchedule, setWorkSchedule] = useState(
    source?.residentPrivacy ?? null,
  );
  const [savingSchedule, startSavingSchedule] = useTransition();
  const persistedConfiguration = source?.origem === "POSTGRESQL_PRISMA";

  if (!configuration) {
    return (
      <p role="status" className="text-sm text-slate-600">
        A API não retornou a configuração desta prefeitura.
      </p>
    );
  }

  const enabledModules = configuration.modules.filter(
    (module) => module.enabled,
  ).length;
  const activeUnits = configuration.units.filter((unit) => unit.active).length;
  const update = (
    transform: (
      current: MunicipalConfigurationData,
    ) => MunicipalConfigurationData,
  ) => {
    if (persistedConfiguration) {
      setNotice(
        "Este campo ainda não tem persistência configurada no banco. O expediente e a política de moradores podem ser alterados abaixo.",
      );
      return;
    }
    setConfiguration((current) => (current ? transform(current) : current));
    setNotice(
      "Alteração demonstrativa nesta sessão; ainda não persistida pela API.",
    );
  };
  const saveWorkSchedule = (next: MunicipalWorkSchedule) => {
    startSavingSchedule(async () => {
      setNotice("Salvando expediente da prefeitura...");
      const result = await updateWorkScheduleAction(next);
      if (!result.ok) {
        setNotice(`Não foi possível salvar: ${result.message}`);
        return;
      }
      setWorkSchedule(result.configuration);
      setNotice(`Expediente salvo para ${configuration.municipio}.`);
    });
  };
  const applyDemoSchedule = () => {
    if (!workSchedule) return;
    saveWorkSchedule({
      ...workSchedule,
      horarioInicio: "00:00",
      horarioFim: "23:59",
      diasPermitidos: workDays.map(([day]) => day),
      vigenciaAtiva: true,
    });
  };
  const restoreWeekdaySchedule = () => {
    if (!workSchedule) return;
    saveWorkSchedule({
      ...workSchedule,
      horarioInicio: "07:00",
      horarioFim: "17:00",
      diasPermitidos: ["SEG", "TER", "QUA", "QUI", "SEX"],
      vigenciaAtiva: true,
    });
  };

  return (
    <div className="space-y-5">
      <PageHeading
        eyebrow="Administração · configuração municipal"
        title="Configuração da prefeitura"
        description="Consulte os serviços, unidades e parâmetros recebidos da API para a prefeitura autenticada."
        action={
          <span className="bg-emerald-100 px-3 py-2 text-xs font-bold uppercase tracking-wide text-emerald-900">
            {configuration.status}
          </span>
        }
      />

      {persistedConfiguration && (
        <p className="rounded-[var(--radius-default)] border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
          Unidades, serviços, identidade visual, catálogos e territórios são
          lidos do PostgreSQL. Os controles sem armazenamento no schema ficam
          somente para consulta; a política de moradores e o expediente são
          persistidos.
        </p>
      )}

      <Panel
        title="Prefeitura em configuração"
        description="O escopo é definido pela sessão e pela prefeitura da rota da API."
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <p className="text-xs font-semibold text-slate-500">Prefeitura</p>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              {configuration.municipio}
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500">Código IBGE</p>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              {configuration.ibgeCode}
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500">
              Secretarias vinculadas
            </p>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              {configuration.secretariats
                .map((item) => item.name)
                .join(" · ") || "Nenhuma secretaria retornada"}
            </p>
          </div>
        </div>
        {notice && (
          <p
            role="status"
            className="mt-3 flex items-center gap-2 text-xs font-semibold text-emerald-800"
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            {notice}
          </p>
        )}
      </Panel>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Unidades ativas"
          value={String(activeUnits)}
          detail={`${configuration.units.length} unidades retornadas pela API`}
        />
        <MetricCard
          label="Serviços habilitados"
          value={String(enabledModules)}
          detail={`${configuration.modules.length} serviços disponíveis`}
        />
        <MetricCard
          label="Territórios"
          value={String(configuration.territoryCount)}
          detail="Cadastro territorial municipal"
        />
        <MetricCard
          label="Produtos cadastrados"
          value={String(configuration.productCount)}
          detail="Itens retornados pelo estoque da API"
        />
      </div>

      {workSchedule && (
        <Panel
          title="Expediente de campo por prefeitura"
          description={`Esta configuração vale para ${configuration.municipio} e controla a consulta de dados do morador pelo ACE.`}
          action={
            <Clock3 className="h-5 w-5 text-blue-700" aria-hidden="true" />
          }
        >
          <p className="mb-4 border-l-4 border-amber-400 bg-amber-50 p-3 text-sm text-amber-950">
            O expediente controla a exibição de nome e CPF na ficha do imóvel. O
            envio de visitas segue as regras próprias da operação.
          </p>
          <div className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-700">
                Início
                <input
                  type="time"
                  value={workSchedule.horarioInicio}
                  onChange={(event) =>
                    setWorkSchedule({
                      ...workSchedule,
                      horarioInicio: event.target.value,
                    })
                  }
                  className={fieldClass}
                />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Fuso horário
                <select
                  value={workSchedule.fusoHorario}
                  onChange={(event) =>
                    setWorkSchedule({
                      ...workSchedule,
                      fusoHorario: event.target.value,
                    })
                  }
                  className={fieldClass}
                >
                  <option value="America/Recife">America/Recife</option>
                  <option value="America/Sao_Paulo">America/Sao_Paulo</option>
                  <option value="America/Manaus">America/Manaus</option>
                  <option value="America/Rio_Branco">America/Rio_Branco</option>
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Fim
                <input
                  type="time"
                  value={workSchedule.horarioFim}
                  onChange={(event) =>
                    setWorkSchedule({
                      ...workSchedule,
                      horarioFim: event.target.value,
                    })
                  }
                  className={fieldClass}
                />
              </label>
              <label className="flex items-center gap-2 border border-slate-200 px-3 py-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={workSchedule.vigenciaAtiva}
                  onChange={(event) =>
                    setWorkSchedule({
                      ...workSchedule,
                      vigenciaAtiva: event.target.checked,
                    })
                  }
                  className="h-4 w-4 accent-blue-700"
                />
                Aplicar restrição de expediente ao acesso de dados pessoais
              </label>
            </div>

            <fieldset>
              <legend className="text-xs font-semibold text-slate-700">
                Dias permitidos
              </legend>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
                {workDays.map(([day, label]) => (
                  <label
                    key={day}
                    className="flex min-h-11 items-center justify-center gap-2 border border-slate-200 px-2 py-2 text-sm text-slate-700"
                  >
                    <input
                      type="checkbox"
                      checked={workSchedule.diasPermitidos.includes(day)}
                      onChange={(event) => {
                        const days = new Set(workSchedule.diasPermitidos);
                        if (event.target.checked) days.add(day);
                        else days.delete(day);
                        setWorkSchedule({
                          ...workSchedule,
                          diasPermitidos: [...days],
                        });
                      }}
                      className="h-4 w-4 accent-blue-700"
                    />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>
          </div>

          <div className="mt-4 grid gap-3 border-t border-slate-200 pt-4 sm:grid-cols-2">
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={workSchedule.exibirDadosMoradorParaAce}
                onChange={(event) =>
                  setWorkSchedule({
                    ...workSchedule,
                    exibirDadosMoradorParaAce: event.target.checked,
                  })
                }
                className="h-4 w-4 accent-blue-700"
              />
              Permitir consulta dos dados do morador pelo ACE
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={workSchedule.mascararCpfParaAce}
                onChange={(event) =>
                  setWorkSchedule({
                    ...workSchedule,
                    mascararCpfParaAce: event.target.checked,
                  })
                }
                className="h-4 w-4 accent-blue-700"
              />
              Mascarar CPF para o ACE
            </label>
          </div>

          <div className="grid gap-2 border-t border-slate-200 pt-4 sm:grid-cols-2 xl:grid-cols-[auto_1fr_1fr]">
            <button
              type="button"
              disabled={
                savingSchedule || workSchedule.diasPermitidos.length === 0
              }
              onClick={() => saveWorkSchedule(workSchedule)}
              className="inline-flex min-h-11 items-center justify-center gap-2 bg-blue-800 px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              {savingSchedule ? "Salvando..." : "Salvar expediente"}
            </button>
            <button
              type="button"
              disabled={savingSchedule}
              onClick={applyDemoSchedule}
              className="min-h-11 border border-blue-300 px-4 text-sm font-semibold text-blue-800 disabled:opacity-60"
            >
              Aplicar expediente de demonstração · 24 horas
            </button>
            <button
              type="button"
              disabled={savingSchedule}
              onClick={restoreWeekdaySchedule}
              className="min-h-11 border border-slate-300 px-4 text-sm font-semibold text-slate-700 disabled:opacity-60"
            >
              Restaurar 07:00–17:00 · seg–sex
            </button>
          </div>
          <p className="mt-3 text-xs text-slate-500" aria-live="polite">
            {savingSchedule ? "Salvando..." : notice}
          </p>
        </Panel>
      )}

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Panel
          title="Unidades organizacionais"
          description="Unidades vinculadas à prefeitura retornadas pela API."
          action={
            <Building2 className="h-5 w-5 text-blue-700" aria-hidden="true" />
          }
        >
          <ul className="space-y-2">
            {configuration.units.map((unit) => (
              <li
                key={unit.id}
                className="flex items-center justify-between gap-3 border border-slate-200 p-3"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {unit.name}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {unit.type.toLocaleLowerCase("pt-BR")}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={persistedConfiguration}
                  aria-pressed={unit.active}
                  onClick={() =>
                    update((current) => ({
                      ...current,
                      units: current.units.map((item) =>
                        item.id === unit.id
                          ? { ...item, active: !item.active }
                          : item,
                      ),
                    }))
                  }
                  className={`min-h-9 min-w-20 px-3 text-xs font-semibold ${unit.active ? "bg-emerald-800 text-white" : "border border-slate-300 text-slate-600"}`}
                >
                  {unit.active ? "Ativa" : "Inativa"}
                </button>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel
          title="Serviços habilitados"
          description="O catálogo e o estado inicial vêm da API. As alterações abaixo são apenas demonstrativas."
          action={
            <Layers3 className="h-5 w-5 text-blue-700" aria-hidden="true" />
          }
        >
          <div className="mb-3 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              disabled={persistedConfiguration}
              onClick={() =>
                update((current) => ({
                  ...current,
                  modules: current.modules.map((item) => ({
                    ...item,
                    enabled: true,
                  })),
                }))
              }
              className="min-h-9 border border-emerald-700 bg-white px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
            >
              Habilitar todos
            </button>
            <button
              type="button"
              disabled={persistedConfiguration}
              onClick={() =>
                update((current) => ({
                  ...current,
                  modules: current.modules.map((item) => ({
                    ...item,
                    enabled: false,
                  })),
                }))
              }
              className="min-h-9 border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Desabilitar todos
            </button>
          </div>
          <ul className="space-y-2">
            {configuration.modules.map((module) => (
              <li
                key={module.id}
                className="flex items-start justify-between gap-3 border border-slate-200 p-3"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {module.label}
                  </p>
                  <p className="mt-1 text-xs leading-5 text-slate-500">
                    {module.description}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-slate-400">
                    {module.route}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={module.enabled}
                  aria-label={`${module.enabled ? "Desabilitar" : "Habilitar"} ${module.label}`}
                  disabled={persistedConfiguration}
                  onClick={() =>
                    update((current) => ({
                      ...current,
                      modules: current.modules.map((item) =>
                        item.id === module.id
                          ? { ...item, enabled: !item.enabled }
                          : item,
                      ),
                    }))
                  }
                  className={`relative mt-1 h-6 w-11 shrink-0 rounded-full transition-colors ${module.enabled ? "bg-emerald-700" : "bg-slate-300"}`}
                >
                  <span
                    className={`absolute top-1 h-4 w-4 rounded-full bg-white transition-transform ${module.enabled ? "left-6" : "left-1"}`}
                  />
                </button>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Panel
          title="Identidade visual"
          description="Marca recebida na configuração municipal da API."
          action={
            <Palette className="h-5 w-5 text-blue-700" aria-hidden="true" />
          }
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
              Nome curto
              <input
                value={configuration.branding.shortName}
                readOnly={persistedConfiguration}
                onChange={(event) =>
                  update((current) => ({
                    ...current,
                    branding: {
                      ...current.branding,
                      shortName: event.target.value,
                    },
                  }))
                }
                className={fieldClass}
              />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Cor principal
              <input
                type="color"
                value={configuration.branding.primaryColor}
                disabled={persistedConfiguration}
                onChange={(event) =>
                  update((current) => ({
                    ...current,
                    branding: {
                      ...current.branding,
                      primaryColor: event.target.value,
                    },
                  }))
                }
                className={`${fieldClass} p-1`}
              />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Cor secundária
              <input
                type="color"
                value={configuration.branding.secondaryColor}
                disabled={persistedConfiguration}
                onChange={(event) =>
                  update((current) => ({
                    ...current,
                    branding: {
                      ...current.branding,
                      secondaryColor: event.target.value,
                    },
                  }))
                }
                className={`${fieldClass} p-1`}
              />
            </label>
            <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
              Identificação da logo
              <input
                value={configuration.branding.logoLabel}
                readOnly={persistedConfiguration}
                onChange={(event) =>
                  update((current) => ({
                    ...current,
                    branding: {
                      ...current.branding,
                      logoLabel: event.target.value,
                    },
                  }))
                }
                className={fieldClass}
              />
            </label>
          </div>
          <div className="mt-4 flex items-center gap-3 border border-slate-200 p-3">
            <span
              className="grid h-12 w-12 place-items-center rounded-full text-xs font-bold text-white"
              style={{ backgroundColor: configuration.branding.primaryColor }}
            >
              {configuration.branding.shortName.slice(0, 2).toUpperCase()}
            </span>
            <div>
              <p className="text-sm font-bold text-slate-900">
                {configuration.branding.shortName}
              </p>
              <p className="text-xs text-slate-500">
                {configuration.branding.logoLabel}
              </p>
            </div>
          </div>
        </Panel>
        {configuration.parameters && (
          <Panel
            title="Parâmetros municipais"
            description="Valores iniciais recebidos da configuração da API."
            action={
              <Settings2 className="h-5 w-5 text-blue-700" aria-hidden="true" />
            }
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-700">
                Duração do ciclo (dias)
                <input
                  type="number"
                  min="1"
                  value={configuration.parameters.cycleDays}
                  readOnly={persistedConfiguration}
                  onChange={(event) =>
                    update((current) => ({
                      ...current,
                      parameters: {
                        ...current.parameters!,
                        cycleDays: Number(event.target.value),
                      },
                    }))
                  }
                  className={fieldClass}
                />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Inspeção de PE (dias)
                <input
                  type="number"
                  min="1"
                  value={configuration.parameters.strategicInspectionDays}
                  readOnly={persistedConfiguration}
                  onChange={(event) =>
                    update((current) => ({
                      ...current,
                      parameters: {
                        ...current.parameters!,
                        strategicInspectionDays: Number(event.target.value),
                      },
                    }))
                  }
                  className={fieldClass}
                />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Zona padrão
                <select
                  value={configuration.parameters.defaultZone}
                  disabled={persistedConfiguration}
                  onChange={(event) =>
                    update((current) => ({
                      ...current,
                      parameters: {
                        ...current.parameters!,
                        defaultZone: event.target.value,
                      },
                    }))
                  }
                  className={fieldClass}
                >
                  <option>Urbana</option>
                  <option>Rural</option>
                  <option>Mista</option>
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Início da semana epidemiológica
                <select
                  value={configuration.parameters.epidemiologicalWeekStart}
                  disabled={persistedConfiguration}
                  onChange={(event) =>
                    update((current) => ({
                      ...current,
                      parameters: {
                        ...current.parameters!,
                        epidemiologicalWeekStart: event.target.value,
                      },
                    }))
                  }
                  className={fieldClass}
                >
                  <option>Domingo</option>
                  <option>Segunda-feira</option>
                </select>
              </label>
            </div>
          </Panel>
        )}
      </div>

      <Panel
        title="Catálogos e territórios"
        description="Catálogos e territórios da prefeitura retornados pela API."
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                <th className="px-3 py-2">Catálogo</th>
                <th className="px-3 py-2">Versão</th>
                <th className="px-3 py-2 text-right">Itens</th>
              </tr>
            </thead>
            <tbody>
              {configuration.catalogs.map((catalog) => (
                <tr
                  key={catalog.name}
                  className="border-b border-slate-100 last:border-0"
                >
                  <td className="px-3 py-3 font-medium text-slate-900">
                    {catalog.name}
                  </td>
                  <td className="px-3 py-3 text-slate-600">
                    {catalog.version}
                  </td>
                  <td className="px-3 py-3 text-right font-semibold text-slate-900">
                    {catalog.items}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
