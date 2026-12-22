export const BRAZIL_REFERENCE_TIME_ZONE = "America/Recife";

export function brazilDateIso(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: BRAZIL_REFERENCE_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value]),
  );
  return `${values.year}-${values.month}-${values.day}`;
}

export function brazilYear(date = new Date()) {
  return Number(
    new Intl.DateTimeFormat("en", {
      timeZone: BRAZIL_REFERENCE_TIME_ZONE,
      year: "numeric",
    }).format(date),
  );
}
