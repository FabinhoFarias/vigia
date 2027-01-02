"use client";

import { useEffect, useRef, useState, type FormEvent, type Ref } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { FieldHelp } from "@/components/plataforma/field-help";
import type { SectorPropertyDTO } from "@/app/api/contracts";
import {
  PropertyOperationSupport,
  type DemoSyncStatus,
} from "@/components/visitas/property-operation-support";

const fieldClass =
  "mt-1 h-10 w-full rounded-[var(--radius-default)] border border-slate-300 bg-white px-3 text-sm outline-none focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/20";
const smallFieldClass =
  "mt-1 block h-10 w-full rounded-[var(--radius-default)] border border-slate-300 bg-white px-2 text-center text-sm outline-none focus:border-brand-primary";
const propertyTypeLabels: Record<SectorPropertyDTO["tipo"], string> = {
  RESIDENCIAL: "Residência",
  PREDIO: "Prédio",
  COMERCIAL: "Comércio",
  TERRENO: "Terreno baldio",
  ESCOLA: "Escola",
  UBS: "Unidade de saúde",
  IGREJA: "Igreja",
  INDUSTRIAL: "Indústria",
  PONTO_ESTRATEGICO: "Ponto estratégico",
  OUTRO: "Outro",
};

function formatDateBr(isoDate: string) {
  const [year, month, day] = isoDate.split("-");
  return `${day}/${month}/${year}`;
}

function formatDateTimeBr(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Data indisponível";
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Recife",
  }).format(date);
}

function dateBrToIso(value: string) {
  const match = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;
  const [, day, month, year] = match;
  const dayNumber = Number(day);
  const monthNumber = Number(month);
  if (monthNumber < 1 || monthNumber > 12 || dayNumber < 1 || dayNumber > 31)
    return null;
  const parsed = new Date(Date.UTC(Number(year), monthNumber - 1, dayNumber));
  if (
    parsed.getUTCFullYear() !== Number(year) ||
    parsed.getUTCMonth() !== monthNumber - 1 ||
    parsed.getUTCDate() !== dayNumber
  )
    return null;
  return `${year}-${month}-${day}`;
}

function todayInRecifeIso() {
  const parts = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Recife",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const value = Object.fromEntries(
    parts.map((part) => [part.type, part.value]),
  );
  return `${value.year}-${value.month}-${value.day}`;
}

function currentTimeInRecife() {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Recife",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date());
}

function visitMatchesCycle(date: string | undefined, cycle: string) {
  if (!date) return false;
  const [year, month] = date.split("-").map(Number);
  if (!Number.isFinite(year) || !Number.isFinite(month)) return false;
  return `${year}-${Math.floor((month - 1) / 2) + 1}` === cycle;
}

function currentCycleKey() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Recife",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  return `${year}-${Math.floor((month - 1) / 2) + 1}`;
}

function Field({
  label,
  name,
  defaultValue,
  type = "text",
}: {
  label: string;
  name: string;
  defaultValue?: string | number;
  type?: string;
}) {
  return (
    <label className="text-xs font-semibold text-slate-700">
      <FieldHelp label={label} />
      <input
        name={name}
        type={type}
        defaultValue={defaultValue ?? (type === "number" ? 0 : undefined)}
        className={fieldClass}
      />
    </label>
  );
}

function StockProductSelect({
  label,
  name,
  defaultValue,
  options,
}: {
  label: string;
  name: string;
  defaultValue?: string;
  options: Array<{ id: string; name: string; balance: number; unit: string }>;
}) {
  return (
    <label className="text-xs font-semibold text-slate-700">
      <FieldHelp label={label} />
      <select
        name={name}
        defaultValue={defaultValue ?? ""}
        className={fieldClass}
      >
        <option value="">Nenhum produto utilizado</option>
        {options.map((item) => (
          <option key={item.id} value={item.name}>
            {item.name} · saldo {item.balance} {item.unit}
          </option>
        ))}
      </select>
      <span className="mt-1 block text-[11px] font-normal text-slate-500">
        Opções carregadas do estoque municipal.
      </span>
    </label>
  );
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
      <header className="border-b border-slate-200 px-4 py-3 sm:px-5">
        <h2 className="text-base font-bold text-slate-950">{title}</h2>
        {description && (
          <p className="mt-1 text-xs leading-5 text-slate-600">{description}</p>
        )}
      </header>
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
}

export function ResidentPrivacyDialog({
  property,
  onClose,
  dialogRef,
}: {
  property: SectorPropertyDTO;
  onClose: () => void;
  dialogRef?: Ref<HTMLElement>;
}) {
  const residents = (property.moradoresResponsaveis ?? []).filter(
    (resident) => resident.visivel,
  );

  return (
    <div
      className="fixed inset-0 z-[9990] flex items-center justify-center bg-white/95 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="resident-dialog-title"
        aria-describedby="resident-dialog-description"
        tabIndex={-1}
        className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-xl"
      >
        <header className="flex items-start justify-between gap-4 border-b border-slate-200 p-4 sm:p-5">
          <div>
            <h2
              id="resident-dialog-title"
              className="text-lg font-bold text-slate-950"
            >
              Moradores responsáveis
            </h2>
            <p
              id="resident-dialog-description"
              className="mt-1 text-xs text-slate-600"
            >
              Dados demonstrativos do imóvel. Use somente para confirmar a
              identificação durante o atendimento.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-9 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Fechar
          </button>
        </header>
        <div className="grid gap-3 p-4 sm:p-5">
          {residents.length ? (
            residents.map((resident, index) => (
              <article
                key={`${property.id}-resident-${index}`}
                className="rounded-lg border border-slate-200 bg-slate-50 p-3"
              >
                <h3 className="font-semibold text-slate-900">
                  {resident.nomeCompleto || "Nome indisponível"}
                </h3>
                <p className="mt-1 text-sm text-slate-700">
                  CPF: {resident.cpf || "Não disponível"}
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  Vínculo com a Atenção Básica: {resident.statusVinculoAps}
                </p>
                {(resident.statusVinculoAps === "AMBIGUO" ||
                  !resident.nomeCompleto ||
                  !resident.cpf) && (
                  <p className="mt-2 text-xs font-medium text-amber-800">
                    {resident.statusVinculoAps === "AMBIGUO"
                      ? "Este cadastro não confirma com segurança o vínculo com a Atenção Básica. Peça ao gestor para verificar essa informação."
                      : "Cadastro incompleto: alguns dados não estão disponíveis."}
                  </p>
                )}
              </article>
            ))
          ) : (
            <p className="text-sm text-slate-600">
              {property.statusConsultaMoradores === "FORA_DO_EXPEDIENTE"
                ? (property.motivoBloqueio ??
                  "A consulta está fora do expediente autorizado.")
                : property.statusConsultaMoradores === "ACESSO_NEGADO"
                  ? "A consulta dos dados de moradores não está autorizada para esta sessão."
                  : property.statusConsultaMoradores === "SEM_REGISTRO_MOCK"
                    ? "Não há registros demonstrativos de moradores para este imóvel."
                    : "Nenhum responsável está disponível para consulta neste imóvel."}
            </p>
          )}
          <dl className="grid gap-2 border-t border-slate-200 pt-3 text-xs text-slate-600 sm:grid-cols-2">
            <div>
              <dt className="font-semibold">Fonte</dt>
              <dd>{property.fonteDadosMoradores ?? "Origem mock"}</dd>
            </div>
            <div>
              <dt className="font-semibold">Atualização da fonte</dt>
              <dd>
                {property.fonteAtualizadaEm
                  ? formatDateTimeBr(property.fonteAtualizadaEm)
                  : "Não informada pela origem demonstrativa"}
                {property.atualizacaoFonte === "SIMULADA" && " (data fictícia)"}
              </dd>
            </div>
            {property.consultadoEm && (
              <div>
                <dt className="font-semibold">Consultado em</dt>
                <dd>{formatDateTimeBr(property.consultadoEm)}</dd>
              </div>
            )}
          </dl>
          {property.mascararCpfParaAce && (
            <p className="text-xs text-slate-500">
              Os CPFs são exibidos parcialmente conforme a política municipal.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}

export function PropertyVisitForm({
  property,
  cycle,
  cycleId,
  saveVisit,
  stockItems = [],
  operationActions,
  initialSyncStatus,
}: {
  property: SectorPropertyDTO;
  cycle: string;
  cycleId: string;
  initialSyncStatus?: DemoSyncStatus;
  saveVisit?: (payload: Record<string, unknown>) => Promise<unknown>;
  stockItems?: unknown[];
  operationActions?: {
    createOccurrence: (
      visitId: string,
      input: {
        tipo: string;
        descricao: string;
        categoria: string;
        risco: "BAIXO" | "MEDIO" | "ALTO";
      },
    ) => Promise<{ ok: boolean; message?: string; data?: unknown }>;
    createAttachment: (
      visitId: string,
      input: {
        nome: string;
        tipoMime: "image/jpeg" | "image/png" | "image/webp";
        tamanhoBytes: number;
        descricao?: string;
      },
    ) => Promise<{ ok: boolean; message?: string }>;
    createReturn: (input: {
      imovelId: string;
      cicloId: string;
      motivo: "RECUSA" | "FECHADO" | "RETORNO" | "OUTRO";
      observacao?: string;
      dataPrevista?: string;
      visitaId?: string;
    }) => Promise<{ ok: boolean; message?: string }>;
    synchronize: (input: {
      operationUuid: string;
      tipo: string;
      entidade: string;
      registroId: string;
      cicloId: string;
      payload: Record<string, unknown>;
      status: "SINCRONIZADO";
    }) => Promise<{ ok: boolean; message?: string }>;
  };
}) {
  const larvicideOptions = (stockItems ?? []).filter((item) =>
    ["bti", "diflu"].includes(String((item as Record<string, unknown>).id)),
  );
  const existingVisit =
    property.ultimaVisita &&
    visitMatchesCycle(property.ultimaVisita.dataAtividade, cycle)
      ? property.ultimaVisita
      : null;
  const existingForm = existingVisit?.formulario;
  const residentAccessEnabled = property.exibirDadosMoradorParaAce === true;
  const isCurrentCycle = cycle === currentCycleKey();
  const [message, setMessage] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [showResidents, setShowResidents] = useState(false);
  const residentsTriggerRef = useRef<HTMLButtonElement>(null);
  const residentsDialogRef = useRef<HTMLElement>(null);
  const savingRef = useRef(false);
  const [horaEntrada] = useState(
    existingForm?.horaEntrada ?? currentTimeInRecife(),
  );
  const [syncStatus, setSyncStatus] = useState<DemoSyncStatus>(
    () =>
      initialSyncStatus ??
      (existingVisit?.operacaoSync.status === "RECEBIDA"
        ? "SINCRONIZADO"
        : "PENDENTE"),
  );
  const [liInspected, setLiInspected] = useState(
    existingForm?.imovelInspecionado ?? true,
  );
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!showResidents) return;
    const previousOverflow = document.body.style.overflow;
    const trigger = residentsTriggerRef.current;
    document.body.style.overflow = "hidden";
    residentsDialogRef.current?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setShowResidents(false);
        return;
      }
      if (event.key !== "Tab" || !residentsDialogRef.current) return;
      const focusable =
        residentsDialogRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
      const first = focusable.item(0);
      const last = focusable.item(focusable.length - 1);
      if (!first || !last) {
        event.preventDefault();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      trigger?.focus();
    };
  }, [showResidents]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingRef.current || !isCurrentCycle) return;
    const form = event.currentTarget;
    const formData = new FormData(form);
    const dateBr = String(formData.get("dataAtividadeBr") ?? "");
    const dateIso = dateBrToIso(dateBr);
    if (!dateIso) {
      setMessage("Informe a data no formato dd/mm/aaaa.");
      return;
    }
    formData.set("dataAtividade", dateIso);
    formData.set("versaoFormulario", "2");
    if (formData.get("acesso") === "DESOCUPADO") {
      formData.set("acesso", "FECHADO");
      formData.set("imovelDesocupado", "S");
    } else {
      formData.delete("imovelDesocupado");
    }
    const data = Object.fromEntries(formData);
    if (!saveVisit) {
      setMessage("O serviço de registro da visita está indisponível.");
      return;
    }
    savingRef.current = true;
    setIsSaving(true);
    setMessage("");
    try {
      const result = await saveVisit(data);
      if (
        result &&
        typeof result === "object" &&
        "ok" in result &&
        result.ok === false
      ) {
        setMessage(
          "message" in result && typeof result.message === "string"
            ? result.message
            : "Não foi possível registrar a visita. Confira os dados e tente novamente.",
        );
        return;
      }
      setSyncStatus("SINCRONIZADO");
      setMessage("Visita registrada e atualizada.");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? `Não foi possível registrar a visita. ${error.message}`
          : "Não foi possível registrar a visita. Tente novamente.",
      );
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link
            href="/visitas"
            className="text-sm font-semibold text-brand-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
          >
            ← Voltar aos imóveis
          </Link>
          <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-brand-primary">
            {property.codigoLocal} · Ciclo {cycle}
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-950">
            {property.logradouro}, {property.numero}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {propertyTypeLabels[property.tipo]} · Quarteirão{" "}
            {property.quarteirao} · {property.setor} ·{" "}
            {property.complemento || "Sem complemento"}
          </p>
        </div>
        <div className="flex flex-col items-start gap-1 sm:items-end">
          <button
            type="button"
            ref={residentsTriggerRef}
            disabled={!residentAccessEnabled}
            aria-haspopup="dialog"
            aria-expanded={showResidents}
            onClick={() => setShowResidents(true)}
            className="min-h-8 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-brand-primary hover:text-brand-primary disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
          >
            Ver moradores
          </button>
          {!residentAccessEnabled && (
            <p className="max-w-60 text-xs text-slate-500">
              A exibição de dados de moradores está desativada na configuração
              municipal.
            </p>
          )}
        </div>
      </div>
      {showResidents && residentAccessEnabled && typeof document !== "undefined"
        ? createPortal(
            <ResidentPrivacyDialog
              property={property}
              dialogRef={residentsDialogRef}
              onClose={() => setShowResidents(false)}
            />,
            document.body,
          )
        : null}
      <form id="property-visit-form" ref={formRef} onSubmit={save}>
        <fieldset
          disabled={!isCurrentCycle}
          className="flex flex-col gap-4 border-0 p-0"
        >
          <Section
            title="Atividade e situação da visita"
            description="Identifique a atividade executada e o resultado do acesso ao imóvel."
          >
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="text-xs font-semibold text-slate-700">
                <FieldHelp label="Atividade" />
                <select
                  name="atividade"
                  className={fieldClass}
                  defaultValue={existingForm?.atividade ?? "LI_T"}
                >
                  <option value="LI">LI — Levantamento de índice</option>
                  <option value="LI_T">LI + tratamento</option>
                  <option value="PE">Ponto estratégico</option>
                  <option value="T">Tratamento</option>
                  <option value="DF">Delimitação de foco</option>
                  <option value="PVE">Pesquisa vetorial especial</option>
                </select>
              </label>
              <Field
                label="Data da atividade (dd/mm/aaaa)"
                name="dataAtividadeBr"
                defaultValue={formatDateBr(
                  existingVisit?.dataAtividade ?? todayInRecifeIso(),
                )}
              />
              <label className="text-xs font-semibold text-slate-700">
                <FieldHelp label="Hora de entrada" />
                <input
                  name="horaEntrada"
                  type="time"
                  value={horaEntrada}
                  readOnly
                  aria-describedby="hora-entrada-ajuda"
                  className={`${fieldClass} cursor-not-allowed bg-slate-50`}
                />
                <span
                  id="hora-entrada-ajuda"
                  className="mt-1 block text-[11px] font-normal text-slate-500"
                >
                  Registrada ao abrir a ficha.
                </span>
              </label>
              <label className="text-xs font-semibold text-slate-700">
                <FieldHelp label="Acesso ao imóvel" />
                <select
                  name="acesso"
                  className={fieldClass}
                  defaultValue={
                    existingVisit?.situacao === "DESOCUPADO"
                      ? "DESOCUPADO"
                      : (existingVisit?.acesso ?? "REALIZADO")
                  }
                >
                  <option value="REALIZADO">Visita realizada</option>
                  <option value="RECUSA">Recusa</option>
                  <option value="FECHADO">Ninguém em casa / fechado</option>
                  <option value="DESOCUPADO">Imóvel desocupado</option>
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-700">
                <FieldHelp label="Tipo da visita" />
                <select
                  name="tipoVisita"
                  className={fieldClass}
                  defaultValue={existingForm?.tipoVisita ?? "N"}
                >
                  <option value="N">N — Normal</option>
                  <option value="R">R — Recuperação</option>
                </select>
              </label>
              <Field
                label="Supervisor"
                name="supervisor"
                defaultValue={existingForm?.supervisor ?? "Gestor ACE"}
              />
            </div>
          </Section>
          <Section title="Identificação do imóvel">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <Field
                label="Nº do quarteirão"
                name="quarteirao"
                type="number"
                defaultValue={property.quarteirao}
              />
              <Field
                label="Sequência do quarteirão"
                name="sequenciaQuarteirao"
                type="number"
                defaultValue={property.sequenciaPercurso}
              />
              <Field label="Lado" name="lado" defaultValue={property.lado} />
              <Field
                label="Nome do logradouro"
                name="logradouro"
                defaultValue={property.logradouro}
              />
              <Field
                label="Número"
                name="numero"
                defaultValue={property.numero}
              />
              <Field
                label="Sequência do número"
                name="sequenciaNumero"
                type="number"
                defaultValue={existingForm?.sequenciaNumero}
              />
              <Field
                label="Complemento"
                name="complemento"
                defaultValue={property.complemento}
              />
            </div>
          </Section>
          <Section
            title="Depósitos inspecionados"
            description="Informe a quantidade encontrada em cada categoria e marque se o imóvel integrou o levantamento de índice."
          >
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
              {["A1", "A2", "B", "C", "D1", "D2", "E"].map((type) => (
                <label
                  key={type}
                  className="flex flex-col text-center text-xs font-semibold text-slate-700"
                >
                  <span className="flex h-4 items-center justify-center">
                    <FieldHelp label={type} />
                  </span>
                  <input
                    name={`deposito_${type}`}
                    type="number"
                    min="0"
                    defaultValue={
                      existingForm?.depositos?.[
                        type as keyof typeof existingForm.depositos
                      ] ?? 0
                    }
                    className={smallFieldClass}
                  />
                </label>
              ))}
              <div className="col-span-4 flex flex-col text-xs font-semibold text-slate-700 sm:col-span-1">
                <span className="flex h-4 items-center justify-center text-center">
                  <FieldHelp label="Levantamento de índice" />
                </span>
                <input
                  type="hidden"
                  name="imovelInspecionado"
                  value={liInspected ? "S" : "N"}
                />
                <div className="mt-1 flex h-10 rounded-[var(--radius-default)] border border-slate-300 bg-white p-1">
                  <button
                    type="button"
                    aria-pressed={liInspected}
                    onClick={() => setLiInspected(true)}
                    className={`flex-1 rounded-[var(--radius-default)] px-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary ${liInspected ? "bg-brand-primary text-brand-primary-contrast" : "text-slate-700 hover:bg-slate-100"}`}
                  >
                    Sim
                  </button>
                  <button
                    type="button"
                    aria-pressed={!liInspected}
                    onClick={() => setLiInspected(false)}
                    className={`flex-1 rounded-[var(--radius-default)] px-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary ${!liInspected ? "bg-brand-primary text-brand-primary-contrast" : "text-slate-700 hover:bg-slate-100"}`}
                  >
                    Não
                  </button>
                </div>
              </div>
            </div>
          </Section>
          <Section title="Coleta de amostra">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field
                label="Nº da amostra inicial"
                name="amostraInicial"
                type="number"
                defaultValue={existingForm?.amostraInicial}
              />
              <Field
                label="Nº da amostra final"
                name="amostraFinal"
                type="number"
                defaultValue={existingForm?.amostraFinal}
              />
              <Field
                label="Quantidade de tubitos"
                name="quantidadeTubitos"
                type="number"
                defaultValue={existingForm?.quantidadeTubitos}
              />
            </div>
          </Section>
          <Section title="Tratamentos realizados">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field
                label="Depósitos eliminados"
                name="depositosEliminados"
                type="number"
                defaultValue={existingForm?.depositosEliminados}
              />
              <label className="text-xs font-semibold text-slate-700">
                <FieldHelp label="Imóvel tratado" />
                <select
                  name="imovelTratado"
                  className={fieldClass}
                  defaultValue={existingForm?.imovelTratado ? "S" : "N"}
                >
                  <option value="N">Não</option>
                  <option value="S">Sim</option>
                </select>
              </label>
              <StockProductSelect
                label="Larvicida 1 — tipo"
                name="larvicida1Tipo"
                defaultValue={existingForm?.larvicida1Tipo}
                options={larvicideOptions.map((item) => {
                  const row = item as Record<string, unknown>;
                  return {
                    id: String(row.id),
                    name: String(row.name ?? row.nome ?? row.id),
                    balance: Number(row.balance ?? row.saldo ?? 0),
                    unit: String(row.unit ?? row.unidade ?? "un"),
                  };
                })}
              />
              <Field
                label="Larvicida 1 — quantidade (g)"
                name="larvicida1Quantidade"
                type="number"
                defaultValue={existingForm?.larvicida1Quantidade}
              />
              <Field
                label="Larvicida 1 — depósitos tratados"
                name="larvicida1Depositos"
                type="number"
                defaultValue={existingForm?.larvicida1Depositos}
              />
              <StockProductSelect
                label="Larvicida 2 — tipo"
                name="larvicida2Tipo"
                defaultValue={existingForm?.larvicida2Tipo}
                options={larvicideOptions.map((item) => {
                  const row = item as Record<string, unknown>;
                  return {
                    id: String(row.id),
                    name: String(row.name ?? row.nome ?? row.id),
                    balance: Number(row.balance ?? row.saldo ?? 0),
                    unit: String(row.unit ?? row.unidade ?? "un"),
                  };
                })}
              />
              <Field
                label="Larvicida 2 — quantidade (g)"
                name="larvicida2Quantidade"
                type="number"
                defaultValue={existingForm?.larvicida2Quantidade}
              />
              <Field
                label="Larvicida 2 — depósitos tratados"
                name="larvicida2Depositos"
                type="number"
                defaultValue={existingForm?.larvicida2Depositos}
              />
              <Field
                label="Perifocal — tipo"
                name="perifocalTipo"
                defaultValue={existingForm?.perifocalTipo}
              />
              <Field
                label="Perifocal — quantidade de cargas"
                name="perifocalCargas"
                type="number"
                defaultValue={existingForm?.perifocalCargas}
              />
            </div>
          </Section>
          <Section title="Observações para o gestor">
            <label className="text-xs font-semibold text-slate-700">
              <FieldHelp label="Observações para o gestor" />
              <span className="mt-1 block text-xs font-normal leading-5 text-slate-600">
                Use para situações que precisam de intervenção ou conferência do
                gestor, como imóvel fechado recorrente, recusa, conflito
                territorial, ponto estratégico ou pendência administrativa.
              </span>
              <textarea
                name="observacoes"
                rows={4}
                defaultValue={existingForm?.observacoes}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3 text-sm outline-none focus:border-brand-primary"
              />
            </label>
          </Section>
        </fieldset>
      </form>
      <section className="flex flex-col gap-4 border-t border-slate-300 pt-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-bold text-slate-950">
            Registros complementares da operação
          </h2>
          <p className="text-sm text-slate-600">
            Depois de salvar a ficha, complemente o registro com histórico,
            sincronização, ocorrências e anexos.
          </p>
        </div>
        <PropertyOperationSupport
          property={property}
          syncStatus={syncStatus}
          visitId={existingVisit?.id}
          cycleId={cycleId}
          createOccurrence={operationActions?.createOccurrence}
          createAttachment={operationActions?.createAttachment}
          createReturn={operationActions?.createReturn}
          synchronize={operationActions?.synchronize}
          readOnly={!isCurrentCycle}
        />
      </section>
      <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-slate-200 bg-white p-4 text-center shadow-sm">
        <p
          role={message.startsWith("Visita registrada") ? "status" : "alert"}
          aria-live="polite"
          className={`text-sm font-semibold ${message.startsWith("Visita registrada") ? "text-brand-primary-ink" : "text-red-800"}`}
        >
          {message}
        </p>
        <button
          type="submit"
          form="property-visit-form"
          disabled={!isCurrentCycle || isSaving}
          className="min-h-11 rounded-[var(--radius-default)] bg-brand-primary px-5 text-sm font-semibold text-brand-primary-contrast hover:bg-brand-primary-hover disabled:cursor-wait disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
        >
          {!isCurrentCycle
            ? "Ciclo encerrado — somente leitura"
            : isSaving
              ? "Registrando visita..."
              : "Enviar visita"}
        </button>
      </div>
    </div>
  );
}
