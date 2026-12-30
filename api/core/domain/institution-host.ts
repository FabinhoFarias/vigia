/** Normalize an institutional URL/Host header into the value used for lookup. */
export function normalizeInstitutionHost(value: string): string | null {
  try {
    const url = new URL(value.includes("://") ? value : `https://${value}`);
    const hostname = url.hostname.toLowerCase().replace(/^www\./, "");
    return url.port ? `${hostname}:${url.port}` : hostname;
  } catch {
    return null;
  }
}
