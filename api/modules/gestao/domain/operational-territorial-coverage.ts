export type TerritorialCoverage = {
  total: number;
  visited: number;
  pending: number;
  percentage: number;
};

/** Calcula cobertura por imóvel único, limitando as visitas à área atribuída. */
export function calculateTerritorialCoverage(
  assignedPropertyIds: Iterable<string>,
  visitedPropertyIds: Iterable<string>,
): TerritorialCoverage {
  const assigned = new Set(assignedPropertyIds);
  const visited = new Set(visitedPropertyIds);
  let visitedCount = 0;
  for (const propertyId of assigned) {
    if (visited.has(propertyId)) visitedCount += 1;
  }

  const percentage = assigned.size
    ? Math.min(
        100,
        Math.max(0, Math.round((visitedCount / assigned.size) * 100)),
      )
    : 0;
  return {
    total: assigned.size,
    visited: Math.min(assigned.size, visitedCount),
    pending: Math.max(0, assigned.size - visitedCount),
    percentage,
  };
}
