/** Cobertura operacional calculada por imóveis únicos dentro de um ciclo. */
export function coveragePercentage(
  assignedPropertyIds: readonly string[],
  visitedPropertyIds: readonly string[],
): number {
  const assigned = new Set(assignedPropertyIds);
  if (assigned.size === 0) return 0;
  const visited = new Set(visitedPropertyIds);
  let count = 0;
  for (const propertyId of assigned) if (visited.has(propertyId)) count += 1;
  return Math.min(100, Math.max(0, Math.round((count / assigned.size) * 100)));
}
