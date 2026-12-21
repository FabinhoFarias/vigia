import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  createReportReviewState,
  transitionReportReview,
  type ReportReviewContext,
} from "@/components/digitacao/report-review-state";

const context: ReportReviewContext = {
  period: "SEMANA_EPIDEMIOLOGICA",
  reference: "2026-SE47",
  aceId: "ace-1",
  aceLabel: "Ana Silva",
  generationId: "generation-1",
  generatedAt: "2026-12-01T12:00:00.000Z",
  templateVersion: "resumo-semanal-v1",
  responsible: "Gestor (simulado)",
};

describe("transições simuladas da conferência de relatórios RF-026", () => {
  test("inicia em conferência e exige motivo e observação para devolver", () => {
    const initial = createReportReviewState(context);
    assert.equal(initial.status, "EM_CONFERENCIA");
    assert.equal(initial.history.length, 1);

    const noReason = transitionReportReview(initial, {
      type: "DEVOLVER",
      reason: "",
      observation: "Totais divergentes no resumo.",
    });
    assert.equal(noReason.ok, false);
    if (!noReason.ok) assert.match(noReason.error, /motivo da devolução/);
    assert.equal(noReason.state, initial);

    const noObservation = transitionReportReview(initial, {
      type: "DEVOLVER",
      reason: "DIVERGENCIA_TOTAIS",
      observation: "  ",
    });
    assert.equal(noObservation.ok, false);
    if (!noObservation.ok) assert.match(noObservation.error, /observação/);
  });

  test("registra devolução, correção/regeneração, aprovação e reabertura", () => {
    const initial = createReportReviewState(context);
    const returned = transitionReportReview(
      initial,
      {
        type: "DEVOLVER",
        reason: "PENDENCIA_DIGITACAO",
        observation: "Revisar quantidade de depósitos da semana.",
      },
      "2026-12-02T12:00:00.000Z",
    );
    assert.equal(returned.ok, true);
    if (!returned.ok) return;
    assert.equal(returned.state.status, "DEVOLVIDO");
    assert.equal(returned.state.history.at(-1)?.reason, "PENDENCIA_DIGITACAO");

    const noCorrectionNote = transitionReportReview(returned.state, {
      type: "CORRIGIR",
      note: "  ",
    });
    assert.equal(noCorrectionNote.ok, false);

    const correctedContext = {
      ...context,
      generationId: "generation-2",
      generatedAt: "2026-12-02T13:00:00.000Z",
    };
    const corrected = transitionReportReview(
      returned.state,
      {
        type: "CORRIGIR",
        note: "Contagens conferidas e consolidado regerado.",
        context: correctedContext,
      },
      correctedContext.generatedAt,
    );
    assert.equal(corrected.ok, true);
    if (!corrected.ok) return;
    assert.equal(corrected.state.status, "CORRIGIDO_SIMULADO");
    assert.equal(corrected.state.context.generationId, "generation-2");

    const approved = transitionReportReview(corrected.state, {
      type: "APROVAR",
      justification: "Totais compatíveis com as fichas conferidas.",
    });
    assert.equal(approved.ok, true);
    if (!approved.ok) return;
    assert.equal(approved.state.status, "APROVADO_FECHADO");

    const noJustification = transitionReportReview(approved.state, {
      type: "REABRIR",
      justification: " ",
    });
    assert.equal(noJustification.ok, false);

    const reopened = transitionReportReview(approved.state, {
      type: "REABRIR",
      justification: "Recebida nova ficha que altera o fechamento.",
    });
    assert.equal(reopened.ok, true);
    if (!reopened.ok) return;
    assert.equal(reopened.state.status, "EM_CONFERENCIA");
    assert.equal(reopened.state.history.length, 5);
    assert.equal(
      reopened.state.history.at(-1)?.observation,
      "Recebida nova ficha que altera o fechamento.",
    );
    assert.ok(
      reopened.state.history.every(
        (event) =>
          event.context.period === context.period &&
          event.context.reference === context.reference &&
          event.context.aceId === context.aceId &&
          event.context.aceLabel === context.aceLabel &&
          event.context.templateVersion === context.templateVersion,
      ),
    );
    assert.equal(
      reopened.state.history[0]?.context.generationId,
      "generation-1",
    );
    assert.equal(
      reopened.state.history[2]?.context.generationId,
      "generation-2",
    );
  });
});
