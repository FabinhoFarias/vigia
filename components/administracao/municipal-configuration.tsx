"use client";

import { useState, useTransition } from "react";
import {
  Building2,
  CheckCircle2,
  Clock3,
  Globe2,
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
  type InstitutionalEmailConfigurationInput,
  type UpdateInstitutionalDomainResult,
  type UpdateWorkScheduleResult,
  type MunicipalConfigurationInput,
  type UpdateMunicipalConfigurationResult,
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
  ibgeCode: string | null;
  state: string | null;
  status: string;
  secretariats: Array<{ id?: string; name: string; active: boolean }>;
  units: Array<{
    id?: string;
    name: string;
    type: string | null;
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
  branding: { shortName: string; primaryColor: string } | null;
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
  institutionalAppUrl: string | null;
};

const fieldClass =
  "mt-1 h-10 w-full border border-slate-300 bg-white px-3 text-sm outline-none focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/20";

export function MunicipalConfiguration({
  apiData,
  updateWorkScheduleAction,
  updateMunicipalConfigurationAction,
  updateInstitutionalDomainAction,
  createInstitutionalEmailConfigurationAction,
}: {
  apiData?: unknown;
  updateWorkScheduleAction: (
    configuration: MunicipalWorkSchedule,
  ) => Promise<UpdateWorkScheduleResult>;
  updateMunicipalConfigurationAction: (
    configuration: MunicipalConfigurationInput,
  ) => Promise<UpdateMunicipalConfigurationResult>;
  updateInstitutionalDomainAction: (
    appUrl: string,
  ) => Promise<UpdateInstitutionalDomainResult>;
  createInstitutionalEmailConfigurationAction: (
    configuration: InstitutionalEmailConfigurationInput,
  ) => Promise<UpdateInstitutionalDomainResult>;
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
  const [institutionalAppUrl, setInstitutionalAppUrl] = useState(
    source?.institutionalAppUrl ?? "",
  );
  const [savingSchedule, startSavingSchedule] = useTransition();
  const [savingConfiguration, startSavingConfiguration] = useTransition();
  const [savingDomain, startSavingDomain] = useTransition();
  const [institutionalSetup, setInstitutionalSetup] =
    useState<InstitutionalEmailConfigurationInput>({
      senderName: "",
      senderEmail: "",
      brandName: "",
      brandColor: "",
      appUrl: "",
    });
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
    setConfiguration((current) => (current ? transform(current) : current));
    setNotice(
      persistedConfiguration
        ? "Há alterações pendentes. Salve a configuração municipal para gravá-las no PostgreSQL."
        : "Alteração demonstrativa nesta sessão; ainda não persistida pela API.",
    );
  };
  const saveCompleteConfiguration = (privacy = workSchedule) => {
    const payload: MunicipalConfigurationInput = {
      municipio: configuration.municipio,
      secretariats: configuration.secretariats,
      units: configuration.units,
      modules: configuration.modules.map(({ id, enabled }) => ({
        id,
        enabled,
      })),
      branding: configuration.branding,
      parameters: configuration.parameters,
      ...(privacy ? { residentPrivacy: privacy } : {}),
    };
    startSavingConfiguration(async () => {
      setNotice("Salvando configuração municipal no PostgreSQL...");
      const result = await updateMunicipalConfigurationAction(payload);
      if (!result.ok) {
        setNotice(`Não foi possível salvar: ${result.message}`);
        return;
      }
      setConfiguration(result.configuration as MunicipalConfigurationData);
      setWorkSchedule(result.configuration.residentPrivacy);
      setInstitutionalAppUrl(result.configuration.institutionalAppUrl ?? "");
      setNotice(
        `Configuração municipal salva para ${configuration.municipio}.`,
      );
    });
  };
  const saveWorkSchedule = (next: MunicipalWorkSchedule) => {
    if (persistedConfiguration) {
      setWorkSchedule(next);
      saveCompleteConfiguration(next);
      return;
    }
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
  const saveInstitutionalDomain = () => {
    startSavingDomain(async () => {
      setNotice("Salvando domínio institucional...");
      const result = await updateInstitutionalDomainAction(institutionalAppUrl);
      if (!result.ok) {
        setNotice(`Não foi possível salvar: ${result.message}`);
        return;
      }
      setInstitutionalAppUrl(result.appUrl);
      setNotice(`Domínio de acesso salvo para ${configuration.municipio}.`);
    });
  };
  const createInstitutionalConfiguration = () => {
    startSavingDomain(async () => {
      setNotice("Salvando configuração institucional...");
      const result =
        await createInstitutionalEmailConfigurationAction(institutionalSetup);
      if (!result.ok) {
        setNotice(`Não foi possível salvar: ${result.message}`);
        return;
      }
      setInstitutionalAppUrl(result.appUrl);
      setNotice(
        `Domínio e configuração institucional salvos para ${configuration.municipio}.`,
      );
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
          <span className="bg-brand-primary-soft px-3 py-2 text-xs font-bold uppercase tracking-wide text-brand-primary-ink">
            {configuration.status}
          </span>
        }
      />

      {persistedConfiguration && (
        <p className="rounded-[var(--radius-default)] border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
          Nome, unidades, serviços, identidade visual, parâmetros e política de
          moradores são editáveis e gravados no PostgreSQL. O domínio e os dados
          do remetente de e-mail são salvos em ações próprias.
        </p>
      )}

      <Panel
        title="Prefeitura em configuração"
        description="O escopo é definido pela sessão e pela prefeitura da rota da API."
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-xs font-semibold text-slate-700">
            Nome oficial da prefeitura
            <span className="mt-1 block font-normal text-slate-500">
              Nome institucional exibido nos títulos e documentos.
            </span>
            <input
              value={configuration.municipio}
              onChange={(event) =>
                update((current) => ({
                  ...current,
                  municipio: event.target.value,
                }))
              }
              className={fieldClass}
            />
          </label>
          <div>
            <p className="text-xs font-semibold text-slate-500">Código IBGE</p>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              {configuration.ibgeCode ?? "Não cadastrado"}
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
            className="mt-3 flex items-center gap-2 text-xs font-semibold text-brand-primary-ink"
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            {notice}
          </p>
        )}
      </Panel>

      <Panel
        title="Domínio de acesso institucional"
        description={`O host cadastrado identifica ${configuration.municipio} durante o login e define o tenant efetivo da sessão.`}
        action={<Globe2 className="h-5 w-5 text-blue-700" aria-hidden="true" />}
      >
        {institutionalAppUrl ? (
          <>
            <label className="block text-sm font-semibold text-slate-700">
              URL principal da instituição
              <span className="mt-1 block text-xs font-normal text-slate-500">
                Endereço usado para reconhecer esta prefeitura durante o login.
              </span>
              <input
                type="url"
                value={institutionalAppUrl}
                onChange={(event) => setInstitutionalAppUrl(event.target.value)}
                placeholder="https://saude.exemplo.gov.br"
                className={fieldClass}
              />
            </label>
            <p className="mt-2 text-xs text-slate-600">
              O domínio é gravado em
              configuracao_institucional_prefeitura.app_url. Cada domínio pode
              pertencer a uma única prefeitura.
            </p>
            <button
              type="button"
              disabled={savingDomain || !institutionalAppUrl.trim()}
              onClick={saveInstitutionalDomain}
              className="mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-[var(--radius-default)] bg-brand-primary px-4 text-sm font-semibold text-brand-primary-contrast disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              {savingDomain ? "Salvando..." : "Salvar domínio"}
            </button>
          </>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-semibold text-slate-700">
              Nome do remetente dos e-mails
              <span className="mt-1 block text-xs font-normal text-slate-500">
                Nome que aparecerá como responsável pelas mensagens enviadas.
              </span>
              <input
                value={institutionalSetup.senderName}
                onChange={(event) =>
                  setInstitutionalSetup({
                    ...institutionalSetup,
                    senderName: event.target.value,
                  })
                }
                className={fieldClass}
              />
            </label>
            <label className="text-sm font-semibold text-slate-700">
              Endereço de e-mail do remetente
              <span className="mt-1 block text-xs font-normal text-slate-500">
                Conta que será exibida como origem dos e-mails institucionais.
              </span>
              <input
                type="email"
                value={institutionalSetup.senderEmail}
                onChange={(event) =>
                  setInstitutionalSetup({
                    ...institutionalSetup,
                    senderEmail: event.target.value,
                  })
                }
                className={fieldClass}
              />
            </label>
            <label className="text-sm font-semibold text-slate-700">
              Nome da marca da prefeitura
              <span className="mt-1 block text-xs font-normal text-slate-500">
                Nome mostrado na identificação visual desta instituição.
              </span>
              <input
                value={institutionalSetup.brandName}
                onChange={(event) =>
                  setInstitutionalSetup({
                    ...institutionalSetup,
                    brandName: event.target.value,
                  })
                }
                className={fieldClass}
              />
            </label>
            <label className="text-sm font-semibold text-slate-700">
              Cor principal da marca
              <span className="mt-1 block text-xs font-normal text-slate-500">
                Cor usada nos elementos visuais da prefeitura.
              </span>
              <input
                type="text"
                value={institutionalSetup.brandColor}
                onChange={(event) =>
                  setInstitutionalSetup({
                    ...institutionalSetup,
                    brandColor: event.target.value,
                  })
                }
                placeholder="#006B4F"
                className={fieldClass}
              />
            </label>
            <label className="text-sm font-semibold text-slate-700 sm:col-span-2">
              URL principal da instituição
              <span className="mt-1 block text-xs font-normal text-slate-500">
                Domínio usado para localizar a prefeitura no login.
              </span>
              <input
                type="url"
                value={institutionalSetup.appUrl}
                onChange={(event) =>
                  setInstitutionalSetup({
                    ...institutionalSetup,
                    appUrl: event.target.value,
                  })
                }
                placeholder="https://saude.exemplo.gov.br"
                className={fieldClass}
              />
            </label>
            <label className="text-sm font-semibold text-slate-700 sm:col-span-2">
              Chave de transporte de e-mail (opcional)
              <span className="mt-1 block text-xs font-normal text-slate-500">
                Credencial própria do provedor. Deixe vazia para usar a
                configuração global.
              </span>
              <input
                type="password"
                autoComplete="new-password"
                value={institutionalSetup.providerSecret ?? ""}
                onChange={(event) =>
                  setInstitutionalSetup({
                    ...institutionalSetup,
                    providerSecret: event.target.value,
                  })
                }
                className={fieldClass}
              />
            </label>
            <p className="text-xs text-slate-600 sm:col-span-2">
              O domínio, a marca e os dados de e-mail serão vinculados à
              prefeitura atual. A chave é cifrada antes de ser persistida.
            </p>
            <button
              type="button"
              disabled={
                savingDomain ||
                !institutionalSetup.senderName.trim() ||
                !institutionalSetup.senderEmail.trim() ||
                !institutionalSetup.brandName.trim() ||
                !institutionalSetup.brandColor.trim() ||
                !institutionalSetup.appUrl.trim()
              }
              onClick={createInstitutionalConfiguration}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[var(--radius-default)] bg-brand-primary px-4 text-sm font-semibold text-brand-primary-contrast disabled:cursor-not-allowed disabled:opacity-60 sm:col-span-2 sm:justify-self-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              {savingDomain
                ? "Salvando..."
                : "Salvar configuração institucional"}
            </button>
          </div>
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
                Horário de início do expediente
                <span className="mt-1 block font-normal text-slate-500">
                  A partir deste horário o ACE pode consultar os dados
                  autorizados.
                </span>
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
                Fuso horário da prefeitura
                <span className="mt-1 block font-normal text-slate-500">
                  Define como os horários de início e fim são interpretados.
                </span>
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
                Horário de fim do expediente
                <span className="mt-1 block font-normal text-slate-500">
                  Depois deste horário a consulta de dados do morador é
                  bloqueada.
                </span>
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
                <span>
                  Aplicar horário ao acesso de dados pessoais
                  <span className="mt-1 block text-xs text-slate-500">
                    Quando desmarcado, o horário não bloqueia a consulta do ACE.
                  </span>
                </span>
              </label>
            </div>

            <fieldset>
              <legend className="text-xs font-semibold text-slate-700">
                Dias da semana em que o ACE pode consultar dados do morador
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
              <span>
                Autorizar ACE a consultar nome e CPF dos moradores
                <span className="mt-1 block text-xs text-slate-500">
                  Esta opção libera a consulta, sujeita ao expediente
                  configurado.
                </span>
              </span>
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
              <span>
                Ocultar parte do CPF para o ACE
                <span className="mt-1 block text-xs text-slate-500">
                  Mantém somente os dígitos necessários para conferência.
                </span>
              </span>
            </label>
          </div>

          <div className="grid gap-2 border-t border-slate-200 pt-4 sm:grid-cols-2 xl:grid-cols-[auto_1fr_1fr]">
            <button
              type="button"
              disabled={
                savingSchedule || workSchedule.diasPermitidos.length === 0
              }
              onClick={() => saveWorkSchedule(workSchedule)}
              className="inline-flex min-h-11 items-center justify-center gap-2 bg-brand-primary px-4 text-sm font-semibold text-brand-primary-contrast hover:bg-brand-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              {savingSchedule ? "Salvando..." : "Salvar expediente"}
            </button>
            <button
              type="button"
              disabled={savingSchedule}
              onClick={applyDemoSchedule}
              className="min-h-11 border border-brand-primary px-4 text-sm font-semibold text-brand-primary disabled:opacity-60 hover:bg-brand-primary-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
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
        <div className="grid content-start gap-4">
          <Panel
            title="Unidades organizacionais"
            description="Unidades vinculadas à prefeitura retornadas pela API."
            action={
              <Building2 className="h-5 w-5 text-blue-700" aria-hidden="true" />
            }
          >
            <div className="mb-4 border-b border-slate-200 pb-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Secretarias
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    update((current) => ({
                      ...current,
                      secretariats: [
                        ...current.secretariats,
                        { name: "", active: true },
                      ],
                    }))
                  }
                  className="min-h-9 border border-slate-300 px-3 text-xs font-semibold text-slate-700"
                >
                  Adicionar secretaria
                </button>
              </div>
              <ul className="space-y-2">
                {configuration.secretariats.map((secretariat, index) => (
                  <li
                    key={secretariat.id ?? `secretaria-nova-${index}`}
                    className="flex items-end gap-2 border border-slate-200 p-3"
                  >
                    <label className="min-w-0 flex-1 text-xs font-semibold text-slate-700">
                      Nome da secretaria
                      <input
                        value={secretariat.name}
                        onChange={(event) =>
                          update((current) => ({
                            ...current,
                            secretariats: current.secretariats.map(
                              (item, itemIndex) =>
                                itemIndex === index
                                  ? { ...item, name: event.target.value }
                                  : item,
                            ),
                          }))
                        }
                        className={fieldClass}
                      />
                    </label>
                    <button
                      type="button"
                      aria-pressed={secretariat.active}
                      aria-label={`${secretariat.active ? "Desativar" : "Ativar"} secretaria ${secretariat.name || "nova"}`}
                      onClick={() =>
                        update((current) => ({
                          ...current,
                          secretariats: current.secretariats.map(
                            (item, itemIndex) =>
                              itemIndex === index
                                ? { ...item, active: !item.active }
                                : item,
                          ),
                        }))
                      }
                      className={`min-h-10 min-w-20 px-3 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary ${secretariat.active ? "bg-brand-primary text-brand-primary-contrast" : "border border-slate-300 text-slate-600"}`}
                    >
                      {secretariat.active ? "Ativa" : "Inativa"}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">Unidades</h3>
              <button
                type="button"
                disabled={!configuration.secretariats.some((item) => item.id)}
                onClick={() => {
                  const secretariaId = configuration.secretariats.find(
                    (item) => item.id,
                  )?.id;
                  if (!secretariaId) return;
                  update((current) => ({
                    ...current,
                    units: [
                      ...current.units,
                      {
                        name: "",
                        type: "ADMINISTRATIVA",
                        active: true,
                        secretariaId,
                      },
                    ],
                  }));
                }}
                className="min-h-9 border border-slate-300 px-3 text-xs font-semibold text-slate-700 disabled:opacity-50"
              >
                Adicionar unidade
              </button>
            </div>
            <ul className="space-y-2">
              {configuration.units.map((unit, index) => (
                <li
                  key={unit.id ?? `unidade-nova-${index}`}
                  className="grid gap-2 border border-slate-200 p-3 sm:grid-cols-[1fr_auto]"
                >
                  <div className="grid gap-2 sm:grid-cols-2">
                    <label className="text-xs font-semibold text-slate-700">
                      Nome da unidade
                      <input
                        value={unit.name}
                        onChange={(event) =>
                          update((current) => ({
                            ...current,
                            units: current.units.map((item, itemIndex) =>
                              itemIndex === index
                                ? { ...item, name: event.target.value }
                                : item,
                            ),
                          }))
                        }
                        className={fieldClass}
                      />
                    </label>
                    <label className="text-xs font-semibold text-slate-700">
                      Tipo de unidade
                      <input
                        value={unit.type ?? ""}
                        onChange={(event) =>
                          update((current) => ({
                            ...current,
                            units: current.units.map((item, itemIndex) =>
                              itemIndex === index
                                ? { ...item, type: event.target.value || null }
                                : item,
                            ),
                          }))
                        }
                        className={fieldClass}
                      />
                    </label>
                    <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
                      Secretaria responsável
                      <select
                        value={unit.secretariaId}
                        onChange={(event) =>
                          update((current) => ({
                            ...current,
                            units: current.units.map((item, itemIndex) =>
                              itemIndex === index
                                ? { ...item, secretariaId: event.target.value }
                                : item,
                            ),
                          }))
                        }
                        className={fieldClass}
                      >
                        {configuration.secretariats
                          .filter((item) => item.id)
                          .map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.name || "Secretaria sem nome"}
                            </option>
                          ))}
                      </select>
                    </label>
                  </div>
                  <button
                    type="button"
                    aria-pressed={unit.active}
                    aria-label={`${unit.active ? "Desativar" : "Ativar"} unidade ${unit.name || "nova"}`}
                    onClick={() =>
                      update((current) => ({
                        ...current,
                        units: current.units.map((item, itemIndex) =>
                          itemIndex === index
                            ? { ...item, active: !item.active }
                            : item,
                        ),
                      }))
                    }
                    className={`min-h-10 min-w-20 self-end px-3 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary ${unit.active ? "bg-brand-primary text-brand-primary-contrast" : "border border-slate-300 text-slate-600"}`}
                  >
                    {unit.active ? "Ativa" : "Inativa"}
                  </button>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel
            title="Identidade visual"
            description="Define o nome curto e a cor principal usados para identificar esta prefeitura na plataforma."
            action={
              <Palette className="h-5 w-5 text-blue-700" aria-hidden="true" />
            }
          >
            {configuration.branding ? (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
                    Nome curto da prefeitura
                    <span className="mt-1 block font-normal text-slate-500">
                      Nome exibido na marca e nos identificadores visuais.
                    </span>
                    <input
                      value={configuration.branding.shortName}
                      onChange={(event) =>
                        update((current) => ({
                          ...current,
                          branding: {
                            ...current.branding!,
                            shortName: event.target.value,
                          },
                        }))
                      }
                      className={fieldClass}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    Cor principal da prefeitura
                    <span className="mt-1 block font-normal text-slate-500">
                      Cor usada nos elementos da identidade visual.
                    </span>
                    <input
                      type="color"
                      value={configuration.branding.primaryColor}
                      onChange={(event) =>
                        update((current) => ({
                          ...current,
                          branding: {
                            ...current.branding!,
                            primaryColor: event.target.value,
                          },
                        }))
                      }
                      className={`${fieldClass} p-1`}
                    />
                  </label>
                </div>
                <div className="mt-4 flex items-center gap-3 border border-slate-200 p-3">
                  <span
                    className="grid h-12 w-12 place-items-center rounded-full text-xs font-bold text-white"
                    style={{
                      backgroundColor: configuration.branding.primaryColor,
                    }}
                  >
                    {configuration.branding.shortName.slice(0, 2).toUpperCase()}
                  </span>
                  <div>
                    <p className="text-sm font-bold text-slate-900">
                      {configuration.branding.shortName}
                    </p>
                    <p className="text-xs text-slate-500">
                      Prévia da identidade visual municipal
                    </p>
                  </div>
                </div>
              </>
            ) : (
              <p className="text-sm text-slate-600">
                A prefeitura ainda não possui identidade visual persistida.
              </p>
            )}
          </Panel>

          <Panel
            title="Catálogos e territórios"
            description="Mostra os catálogos municipais, suas versões e a quantidade de itens cadastrados."
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="px-3 py-2">Catálogo</th>
                    <th className="px-3 py-2">Versão</th>
                    <th className="px-3 py-2 text-right">Itens cadastrados</th>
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
                        {catalog.version ?? "Versão não cadastrada"}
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

        <div className="grid content-start gap-4">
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
                onClick={() =>
                  update((current) => ({
                    ...current,
                    modules: current.modules.map((item) => ({
                      ...item,
                      enabled: true,
                    })),
                  }))
                }
                className="min-h-9 border border-brand-primary bg-white px-3 text-xs font-semibold text-brand-primary hover:bg-brand-primary-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
              >
                Habilitar todos
              </button>
              <button
                type="button"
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
                    className={`relative mt-1 h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary ${module.enabled ? "bg-brand-primary" : "bg-slate-300"}`}
                  >
                    <span
                      className={`absolute top-1 h-4 w-4 rounded-full bg-white transition-transform ${module.enabled ? "left-6" : "left-1"}`}
                    />
                  </button>
                </li>
              ))}
            </ul>
          </Panel>
          {configuration.parameters && (
            <Panel
              title="Parâmetros municipais"
              description="Durações e padrões usados para iniciar ciclos, inspeções e registros territoriais."
              action={
                <Settings2
                  className="h-5 w-5 text-blue-700"
                  aria-hidden="true"
                />
              }
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold text-slate-700">
                  Duração padrão do ciclo operacional (dias)
                  <span className="mt-1 block font-normal text-slate-500">
                    Quantidade de dias usada para organizar cada ciclo de
                    trabalho.
                  </span>
                  <input
                    type="number"
                    min="1"
                    value={configuration.parameters.cycleDays}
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
                  Intervalo de inspeção de pontos estratégicos (dias)
                  <span className="mt-1 block font-normal text-slate-500">
                    Frequência prevista para revisitar pontos estratégicos.
                  </span>
                  <input
                    type="number"
                    min="1"
                    value={configuration.parameters.strategicInspectionDays}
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
                  Zona territorial padrão
                  <span className="mt-1 block font-normal text-slate-500">
                    Classificação inicial sugerida para novos territórios.
                  </span>
                  <select
                    value={configuration.parameters.defaultZone}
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
                  Primeiro dia da semana epidemiológica
                  <span className="mt-1 block font-normal text-slate-500">
                    Define o dia usado para iniciar a contagem semanal dos
                    indicadores.
                  </span>
                  <select
                    value={configuration.parameters.epidemiologicalWeekStart}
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
      </div>
      {persistedConfiguration && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-default)] border border-slate-200 bg-white p-4">
          <p className="max-w-2xl text-sm text-slate-600">
            Salve para aplicar alterações de nome, unidades, serviços, marca,
            parâmetros e política de moradores.
          </p>
          <button
            type="button"
            disabled={savingConfiguration || savingSchedule}
            onClick={() => saveCompleteConfiguration()}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[var(--radius-default)] bg-brand-primary px-4 text-sm font-semibold text-brand-primary-contrast disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            {savingConfiguration
              ? "Salvando..."
              : "Salvar configuração municipal"}
          </button>
        </div>
      )}
    </div>
  );
}
