export interface TerritorialCoverageSummary {
  total: number;
  visited: number;
  pending: number;
  percentage: number;
}

/** Calcula cobertura dentro do escopo territorial enviado pela camada externa. */
export function calculateCoverage(
  assignedPropertyIds: Iterable<string>,
  visitedPropertyIds: Iterable<string>,
): TerritorialCoverageSummary {
  const assigned = new Set(assignedPropertyIds);
  const visited = new Set(visitedPropertyIds);
  let visitedCount = 0;
  for (const propertyId of assigned) {
    if (visited.has(propertyId)) visitedCount += 1;
  }
  return {
    total: assigned.size,
    visited: visitedCount,
    pending: Math.max(0, assigned.size - visitedCount),
    percentage: assigned.size
      ? Math.min(
          100,
          Math.max(0, Math.round((visitedCount / assigned.size) * 100)),
        )
      : 0,
  };
}
