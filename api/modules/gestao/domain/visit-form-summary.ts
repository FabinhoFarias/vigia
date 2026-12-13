export interface VisitFormSummary {
  inspectedDeposits: number;
  depositsByType: number[];
  samples: number;
  treated: number;
}

/** Consolida os campos registrados nas fichas de visita. */
export function summarizeVisitForms(
  visits: readonly Record<string, unknown>[],
): VisitFormSummary {
  const depositTypes = ["A1", "A2", "B", "C", "D1", "D2", "E"] as const;
  const forms = visits.map(
    (visit) => (visit.formulario ?? {}) as Record<string, unknown>,
  );
  const depositsByType = depositTypes.map((type) =>
    forms.reduce((sum, form) => {
      const deposits = (form.depositos ?? {}) as Record<string, unknown>;
      const value = Number(deposits[type] ?? form[`deposito_${type}`] ?? 0);
      return sum + (Number.isFinite(value) && value > 0 ? value : 0);
    }, 0),
  );
  return {
    inspectedDeposits: depositsByType.reduce((sum, value) => sum + value, 0),
    depositsByType,
    samples: forms.reduce((sum, form) => {
      const quantity = Number(form.quantidadeTubitos ?? 0);
      return sum + (Number.isFinite(quantity) && quantity > 0 ? quantity : 0);
    }, 0),
    treated: forms.filter(
      (form) => form.imovelTratado === true || form.imovelTratado === "S",
    ).length,
  };
}
