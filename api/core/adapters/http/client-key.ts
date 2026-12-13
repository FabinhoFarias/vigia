import crypto from "node:crypto";

/** Gera uma chave não reversível para limitar tentativas sem guardar o IP. */
export function loginClientKeyFromAddress(ip: string | undefined) {
  return crypto
    .createHash("sha256")
    .update(ip || "unknown")
    .digest("hex");
}
