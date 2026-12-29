export function sessionTokenIsExpired(token: string, now = Date.now()) {
  const payload = token.split(".")[1];
  if (!payload) return true;
  try {
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
    const bytes = Uint8Array.from(atob(padded), (character) =>
      character.charCodeAt(0),
    );
    const claims = JSON.parse(new TextDecoder().decode(bytes)) as {
      exp?: unknown;
    };
    return typeof claims.exp !== "number" || claims.exp * 1000 <= now;
  } catch {
    return true;
  }
}
