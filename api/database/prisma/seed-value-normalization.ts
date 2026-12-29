import { createHash } from "node:crypto";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function prismaUuidFromSeed(value: string) {
  if (uuidPattern.test(value)) return value;
  const bytes = createHash("sha256")
    .update(`vigia-demo:${value}`)
    .digest()
    .subarray(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export async function prismaNumericFromSeed(value: unknown, fieldPath: string) {
  const { BigNumber } = await import("@prisma/orm-postgres/runtime");
  let numericValue: InstanceType<typeof BigNumber>;
  try {
    numericValue = new BigNumber(String(value));
  } catch {
    throw new Error(`O campo numérico ${fieldPath} é inválido.`);
  }
  if (!numericValue.isFinite())
    throw new Error(`O campo numérico ${fieldPath} é inválido.`);
  return numericValue;
}

export function prismaTimestampFromSeed(value: unknown, fieldPath: string) {
  const timestamp =
    value instanceof Date ? new Date(value.getTime()) : new Date(String(value));
  if (Number.isNaN(timestamp.getTime()))
    throw new Error(`O campo de data ${fieldPath} é inválido.`);
  return timestamp;
}
