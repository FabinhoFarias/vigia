export const DEFAULT_MUNICIPAL_TIME_ZONE = "America/Sao_Paulo";

export function resolveMunicipalTimeZone(value?: unknown): string {
  if (typeof value === "string" && value.trim()) {
    try {
      new Intl.DateTimeFormat("en", { timeZone: value.trim() });
      return value.trim();
    } catch {
      // Invalid persisted values use the documented municipal default.
    }
  }
  return DEFAULT_MUNICIPAL_TIME_ZONE;
}

export function municipalDateIso(
  date = new Date(),
  configuredTimeZone?: unknown,
) {
  const timeZone = resolveMunicipalTimeZone(configuredTimeZone);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value]),
  );
  return `${values.year}-${values.month}-${values.day}`;
}

export function municipalYear(date = new Date(), configuredTimeZone?: unknown) {
  return Number(municipalDateIso(date, configuredTimeZone).slice(0, 4));
}

export function brazilDateIso(date = new Date()) {
  return municipalDateIso(date);
}

export function brazilYear(date = new Date()) {
  return municipalYear(date);
}
