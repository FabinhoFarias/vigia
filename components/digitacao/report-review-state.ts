export const reportReturnReasons = [
  { value: "DIVERGENCIA_TOTAIS", label: "Divergência nos totais" },
  { value: "PENDENCIA_DIGITACAO", label: "Pendência de digitação" },
  {
    value: "INCONSISTENCIA_TERRITORIAL",
    label: "Inconsistência territorial",
  },
  { value: "AMOSTRA_INCOMPATIVEL", label: "Amostra incompatível" },
] as const;

export type ReportReturnReason = (typeof reportReturnReasons)[number]["value"];
export type ReportReviewStatus =
  | "EM_CONFERENCIA"
  | "DEVOLVIDO"
  | "CORRIGIDO_SIMULADO"
  | "APROVADO_FECHADO";

export interface ReportReviewContext {
  period: string;
  reference: string;
  aceId: string;
  aceLabel: string;
  generationId: string;
  generatedAt: string;
  templateVersion: string;
  responsible: string;
}

export interface ReportReviewEvent {
  action: string;
  status: ReportReviewStatus;
  occurredAt: string;
  responsible: string;
  reason?: ReportReturnReason;
  observation?: string;
  context: ReportReviewContext;
}

export interface ReportReviewState {
  status: ReportReviewStatus;
  context: ReportReviewContext;
  history: ReportReviewEvent[];
}

export type ReportReviewCommand =
  | {
      type: "DEVOLVER";
      reason: ReportReturnReason | "";
      observation: string;
    }
  | { type: "CORRIGIR"; note: string; context?: ReportReviewContext }
  | { type: "APROVAR"; justification: string }
  | { type: "REABRIR"; justification: string };

export type ReportReviewTransition =
  | { ok: true; state: ReportReviewState }
  | { ok: false; state: ReportReviewState; error: string };

export function createReportReviewState(
  context: ReportReviewContext,
  occurredAt = context.generatedAt || "Horário não informado",
): ReportReviewState {
  return {
    status: "EM_CONFERENCIA",
    context,
    history: [
      {
        action: "Relatório carregado para conferência",
        status: "EM_CONFERENCIA",
        occurredAt,
        responsible: context.responsible,
        context,
      },
    ],
  };
}

export function transitionReportReview(
  state: ReportReviewState,
  command: ReportReviewCommand,
  occurredAt = new Date().toISOString(),
): ReportReviewTransition {
  let status: ReportReviewStatus;
  let action: string;
  let reason: ReportReturnReason | undefined;
  let observation: string | undefined;
  let context = state.context;

  if (command.type === "DEVOLVER") {
    if (!command.reason)
      return { ok: false, state, error: "Selecione o motivo da devolução." };
    observation = command.observation.trim();
    if (!observation)
      return {
        ok: false,
        state,
        error: "Informe uma observação para a devolução.",
      };
    if (
      state.status !== "EM_CONFERENCIA" &&
      state.status !== "CORRIGIDO_SIMULADO"
    )
      return {
        ok: false,
        state,
        error: "Este relatório não pode ser devolvido no estado atual.",
      };
    status = "DEVOLVIDO";
    action = "Relatório devolvido para correção";
    reason = command.reason;
  } else if (command.type === "CORRIGIR") {
    observation = command.note.trim();
    if (!observation)
      return { ok: false, state, error: "Descreva a correção simulada." };
    if (state.status !== "DEVOLVIDO")
      return {
        ok: false,
        state,
        error: "A correção simulada só pode ser registrada após uma devolução.",
      };
    status = "CORRIGIDO_SIMULADO";
    action = "Correção e regeneração simuladas";
    context = command.context ?? state.context;
  } else if (command.type === "APROVAR") {
    observation = command.justification.trim();
    if (!observation)
      return {
        ok: false,
        state,
        error: "Informe a justificativa para aprovar o relatório.",
      };
    if (
      state.status !== "EM_CONFERENCIA" &&
      state.status !== "CORRIGIDO_SIMULADO"
    )
      return {
        ok: false,
        state,
        error: "Conclua ou registre a correção antes de aprovar o relatório.",
      };
    status = "APROVADO_FECHADO";
    action = "Relatório aprovado e fechado (simulado)";
  } else {
    observation = command.justification.trim();
    if (!observation)
      return {
        ok: false,
        state,
        error: "Informe a justificativa para reabrir.",
      };
    if (state.status !== "APROVADO_FECHADO")
      return {
        ok: false,
        state,
        error: "Somente um relatório fechado pode ser reaberto.",
      };
    status = "EM_CONFERENCIA";
    action = "Conferência reaberta";
  }

  const event: ReportReviewEvent = {
    action,
    status,
    occurredAt,
    responsible: context.responsible,
    ...(reason ? { reason } : {}),
    ...(observation ? { observation } : {}),
    context,
  };

  return {
    ok: true,
    state: {
      status,
      context,
      history: [...state.history, event],
    },
  };
}
