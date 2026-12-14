import type { MapBoundsRecord } from "./map-bounds";

export interface Coordinates {
  latitude: number;
  longitude: number;
}

/** Valida coordenadas terrestres e o recorte municipal antes da persistência. */
export function isCoordinateWithinBounds(
  point: Coordinates,
  bounds: MapBoundsRecord,
): boolean {
  const { latitude, longitude } = point;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return false;
  if (latitude === 0 && longitude === 0) return false;
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180)
    return false;
  return (
    latitude >= bounds.minLat &&
    latitude <= bounds.maxLat &&
    longitude >= bounds.minLon &&
    longitude <= bounds.maxLon
  );
}

function distanceMeters(first: Coordinates, second: Coordinates) {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const lat1 = radians(first.latitude);
  const lat2 = radians(second.latitude);
  const deltaLat = lat2 - lat1;
  const deltaLon = radians(second.longitude - first.longitude);
  const a =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLon / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Seleciona eventos dentro do raio e de uma janela temporal fechada. */
export function eventsWithinRadiusAndWindow<
  T extends Coordinates & { timestamp: string },
>(
  events: readonly T[],
  center: Coordinates,
  radiusMeters: number,
  window: { start: string; end: string },
): T[] {
  const start = Date.parse(window.start);
  const end = Date.parse(window.end);
  if (
    !Number.isFinite(radiusMeters) ||
    radiusMeters < 0 ||
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    start > end
  )
    throw new RangeError("Raio ou janela temporal inválidos.");
  return events.filter((event) => {
    const timestamp = Date.parse(event.timestamp);
    return (
      Number.isFinite(timestamp) &&
      timestamp >= start &&
      timestamp <= end &&
      distanceMeters(center, event) <= radiusMeters
    );
  });
}
