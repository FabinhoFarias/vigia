export const workWeekDays = [
  "DOM",
  "SEG",
  "TER",
  "QUA",
  "QUI",
  "SEX",
  "SAB",
] as const;
export type WorkWeekDay = (typeof workWeekDays)[number];
export type ResidentLinkStatus = "CONFIRMADO" | "AMBIGUO" | "INDISPONIVEL";

export interface ResidentPrivacyPolicy {
  exibirDadosMoradorParaAce: boolean;
  mascararCpfParaAce: boolean;
}

export interface AceWorkSchedulePolicy {
  horarioInicio: string;
  horarioFim: string;
  diasPermitidos: readonly WorkWeekDay[];
  fusoHorario: string;
  vigenciaAtiva: boolean;
  excecoesAceIds: readonly string[];
}

export interface MunicipalResidentPrivacyConfiguration
  extends ResidentPrivacyPolicy,
    AceWorkSchedulePolicy {}

export interface EncryptedResidentRecord {
  imovelId: string;
  statusVinculoAps: ResidentLinkStatus;
  nomeCompletoCifrado: string;
  cpfCifrado: string;
}

export interface ResidentAccessAuditEvent {
  actorId: string;
  role: string;
  municipalityId: string;
  propertyId: string;
  occurredAt: string;
  purpose: string;
  outcome: "PERMITIDA" | "NEGADA";
  reason?: string;
}

export class AccessOutsideWorkHoursError extends Error {
  readonly code = "ACCESS_OUTSIDE_WORK_HOURS";
  constructor() {
    super("A consulta de dados pessoais está fora do expediente autorizado.");
    this.name = "AccessOutsideWorkHoursError";
  }
}

const englishDayToCode: Record<string, WorkWeekDay> = {
  Sun: "DOM",
  Mon: "SEG",
  Tue: "TER",
  Wed: "QUA",
  Thu: "QUI",
  Fri: "SEX",
  Sat: "SAB",
};

function minuteOfDay(value: string) {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  return hour <= 23 && minute <= 59 ? hour * 60 + minute : null;
}

export function isWithinWorkSchedule(
  policy: AceWorkSchedulePolicy,
  nowDate: Date,
  aceUserId: string,
): boolean {
  if (!policy.vigenciaAtiva || policy.excecoesAceIds.includes(aceUserId))
    return true;
  return isWithinConfiguredWorkSchedule(policy, nowDate);
}

/** Verifica os dias e horários sem aplicar bypass de vigência ou exceções. */
export function isWithinConfiguredWorkSchedule(
  policy: AceWorkSchedulePolicy,
  nowDate: Date,
): boolean {
  if (!Number.isFinite(nowDate.getTime())) return false;
  const start = minuteOfDay(policy.horarioInicio);
  const end = minuteOfDay(policy.horarioFim);
  if (start === null || end === null || start > end) return false;
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: policy.fusoHorario,
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(nowDate);
    const values = Object.fromEntries(
      parts.map((part) => [part.type, part.value]),
    );
    const day = englishDayToCode[values.weekday ?? ""];
    const current = Number(values.hour) * 60 + Number(values.minute);
    return Boolean(
      day &&
        policy.diasPermitidos.includes(day) &&
        current >= start &&
        current <= end,
    );
  } catch {
    return false;
  }
}

function maskCpf(cpf: string) {
  const digits = cpf.replace(/\D/g, "");
  if (digits.length !== 11) return "***.***.***-**";
  return `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`;
}

export async function resolveResidentPresentation(
  encryptedResident: EncryptedResidentRecord | null,
  privacyPolicy: ResidentPrivacyPolicy,
  workSchedulePolicy: AceWorkSchedulePolicy,
  actorContext: {
    actorId: string;
    role: string;
    municipalityId: string;
    propertyId: string;
    canViewResidentData: boolean;
  },
  nowDate: Date,
  decryptSensitiveField: (ciphertext: string, tenantId: string) => string,
) {
  const statusVinculoAps =
    encryptedResident?.statusVinculoAps ?? "INDISPONIVEL";
  const isManager =
    actorContext.role === "GESTOR" || actorContext.role === "ADMIN";
  const authorizedAce =
    actorContext.role === "AGENTE_CAMPO" && actorContext.canViewResidentData;
  if (
    (!privacyPolicy.exibirDadosMoradorParaAce && !isManager) ||
    (!isManager && !authorizedAce) ||
    !encryptedResident
  ) {
    return {
      statusVinculoAps,
      visivel: false as const,
      motivoOcultacao: "POLITICA_MUNICIPAL" as const,
    };
  }
  if (
    !isManager &&
    !isWithinConfiguredWorkSchedule(workSchedulePolicy, nowDate)
  )
    throw new AccessOutsideWorkHoursError();

  const nomeCompleto = decryptSensitiveField(
    encryptedResident.nomeCompletoCifrado,
    actorContext.municipalityId,
  );
  const cpfCompleto = decryptSensitiveField(
    encryptedResident.cpfCifrado,
    actorContext.municipalityId,
  );
  return {
    statusVinculoAps,
    visivel: true as const,
    nomeCompleto,
    cpf: privacyPolicy.mascararCpfParaAce ? maskCpf(cpfCompleto) : cpfCompleto,
  };
}
