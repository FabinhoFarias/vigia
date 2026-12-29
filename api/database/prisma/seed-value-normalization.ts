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
  const timestamp = value instanceof Date ? new Date(value.getTime()) : new Date(String(value));
  if (Number.isNaN(timestamp.getTime()))
    throw new Error(`O campo de data ${fieldPath} é inválido.`);
  return timestamp;
}
