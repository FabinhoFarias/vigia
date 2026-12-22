export const MUNICIPAL_TIME_ZONE = "America/Recife";

export function municipalDateParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: MUNICIPAL_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  return Object.fromEntries(parts.map((part) => [part.type, part.value]));
}

export function municipalDateIso(date = new Date()) {
  const parts = municipalDateParts(date);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function municipalYear(date = new Date()) {
  return Number(municipalDateParts(date).year);
}

/** Parse a civil YYYY-MM-DD date without letting the host timezone shift its day. */
export function municipalDateValue(value: string) {
  return new Date(`${value.slice(0, 10)}T12:00:00.000Z`);
}

export function formatMunicipalMonth(value: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    month: "long",
    timeZone: MUNICIPAL_TIME_ZONE,
  }).format(municipalDateValue(value));
}

export function formatMunicipalDateTime(
  value: string | number | Date,
  options: Intl.DateTimeFormatOptions = {
    dateStyle: "short",
    timeStyle: "short",
  },
) {
  return new Intl.DateTimeFormat("pt-BR", {
    ...options,
    timeZone: MUNICIPAL_TIME_ZONE,
  }).format(new Date(value));
}
