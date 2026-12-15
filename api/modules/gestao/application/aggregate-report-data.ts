export type VisitAggregateInput = Record<string, unknown> & {
  readonly acesso?: unknown;
  readonly imovelId?: unknown;
  readonly dataAtividade?: unknown;
  readonly createdAt?: unknown;
  readonly formulario?: unknown;
};

export interface VisitAggregate {
  readonly visits: number;
  readonly completed: number;
  readonly refusals: number;
  readonly closed: number;
  readonly unoccupied: number;
  readonly distinctProperties: number;
  readonly inspectedDeposits: number;
  readonly depositsByType: number[];
  readonly samples: number;
  readonly treated: number;
  readonly positiveProperties: number;
  readonly positiveContainers: number;
  readonly visitsByDate: ReadonlyArray<{
    date: string;
    visits: number;
    refusals: number;
    closed: number;
    completed: number;
  }>;
}

const depositTypes = ["A1", "A2", "B", "C", "D1", "D2", "E"] as const;

/** Agrega registros já autorizados e filtrados pela camada de aplicação. */
export function aggregateVisitData(
  visits: readonly VisitAggregateInput[],
): VisitAggregate {
  const byDate = new Map<
    string,
    { visits: number; refusals: number; closed: number; completed: number }
  >();
  const properties = new Set<string>();
  const depositsByType = depositTypes.map((type) =>
    visits.reduce((total, visit) => {
      const form = (visit.formulario ?? {}) as Record<string, unknown>;
      const deposits = (form.depositos ?? {}) as Record<string, unknown>;
      const value = Number(deposits[type] ?? form[`deposito_${type}`] ?? 0);
      return total + (Number.isFinite(value) && value > 0 ? value : 0);
    }, 0),
  );
  let samples = 0;
  let treated = 0;
  let positiveContainers = 0;
  const positivePropertyIds = new Set<string>();
  for (const visit of visits) {
    if (visit.imovelId != null) properties.add(String(visit.imovelId));
    const date = String(visit.dataAtividade ?? visit.createdAt ?? "").slice(
      0,
      10,
    );
    const row = byDate.get(date) ?? {
      visits: 0,
      refusals: 0,
      closed: 0,
      completed: 0,
    };
    row.visits += 1;
    if (visit.acesso === "RECUSA") row.refusals += 1;
    if (visit.acesso === "FECHADO") row.closed += 1;
    const form = (visit.formulario ?? {}) as Record<string, unknown>;
    const unoccupied = form.imovelDesocupado === true;
    if (visit.acesso === "REALIZADO" && !unoccupied) row.completed += 1;
    byDate.set(date, row);

    const explicitPositives = (form.depositosPositivos ?? {}) as Record<
      string,
      unknown
    >;
    const positives = Object.keys(explicitPositives).length
      ? explicitPositives
      : ((form.depositos ?? {}) as Record<string, unknown>);
    const positiveCount = Object.values(positives).reduce<number>(
      (sum, value) => sum + Math.max(0, Number(value) || 0),
      0,
    );
    if (positiveCount > 0)
      positivePropertyIds.add(String(visit.imovelId ?? visit.id));
    positiveContainers += positiveCount;
    const quantity = Number(form.quantidadeTubitos ?? 0);
    if (Number.isFinite(quantity) && quantity > 0) samples += quantity;
    if (form.imovelTratado === true || form.imovelTratado === "S") treated += 1;
  }
  return {
    visits: visits.length,
    completed: visits.filter(
      (visit) =>
        visit.acesso === "REALIZADO" &&
        (visit.formulario as Record<string, unknown> | undefined)
          ?.imovelDesocupado !== true,
    ).length,
    refusals: visits.filter((visit) => visit.acesso === "RECUSA").length,
    closed: visits.filter((visit) => visit.acesso === "FECHADO").length,
    unoccupied: visits.filter(
      (visit) =>
        (visit.formulario as Record<string, unknown> | undefined)
          ?.imovelDesocupado === true,
    ).length,
    distinctProperties: properties.size,
    inspectedDeposits: depositsByType.reduce(
      (total, value) => total + value,
      0,
    ),
    depositsByType,
    samples,
    treated,
    positiveProperties: positivePropertyIds.size,
    positiveContainers,
    visitsByDate: [...byDate.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([date, totals]) => ({ date, ...totals })),
  };
}
