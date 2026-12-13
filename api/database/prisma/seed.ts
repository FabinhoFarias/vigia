import "dotenv/config";
import { createHash } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { withPrismaTenant, type PrismaExecutor } from "./prisma-client";
import { createMockDatabase } from "../mock/create-mock-database";
import modelo from "../schema/modelo-relacional.json";

const prisma = new PrismaClient();
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const unsupportedTypes = new Set([
  "GEOMETRY",
  "GEOMETRY(Point, 4326)",
  "DATERANGE",
  "TSTZRANGE",
  "DATE[]",
]);
const enumValues = new Map(
  Object.entries(modelo.enums).map(([name, values]) => [name, new Set(values)]),
);
type PrismaUpsertClient = Record<
  string,
  {
    upsert(args: {
      where: Record<string, unknown>;
      create: Record<string, unknown>;
      update: Record<string, unknown>;
    }): Promise<unknown>;
  }
>;

function prismaDelegateName(entityName: string): string {
  const pascal = entityName
    .split("_")
    .map((part) => part[0]!.toUpperCase() + part.slice(1))
    .join("");
  return pascal[0]!.toLowerCase() + pascal.slice(1);
}

function deterministicUuid(value: string): string {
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

function normalizeRow(
  entity: (typeof modelo.entities)[number],
  source: Record<string, unknown>,
) {
  const result: Record<string, unknown> = {};
  for (const attribute of entity.attributes) {
    if (unsupportedTypes.has(attribute.sourceType)) continue;
    const raw = source[attribute.name];
    if (raw === undefined) continue;
    if (raw === null) {
      result[attribute.name] = null;
      continue;
    }
    if (attribute.sourceType === "UUID") {
      result[attribute.name] = deterministicUuid(String(raw));
      continue;
    }
    if (enumValues.has(attribute.sourceType)) {
      if (enumValues.get(attribute.sourceType)!.has(String(raw)))
        result[attribute.name] = raw;
      continue;
    }
    if (["DATE", "TIMESTAMPTZ"].includes(attribute.sourceType)) {
      const date = raw instanceof Date ? raw : new Date(String(raw));
      if (!Number.isNaN(date.getTime())) result[attribute.name] = date;
      continue;
    }
    result[attribute.name] = raw;
  }
  if (entity.name === "visita" && typeof source.operation_uuid === "string")
    result.operation_uuid = deterministicUuid(source.operation_uuid);
  return result;
}

function topologicalEntities() {
  const names = modelo.entities.map((entity) => entity.name);
  const dependencies = new Map(names.map((name) => [name, new Set<string>()]));
  for (const entity of modelo.entities) {
    if (
      entity.name !== "prefeitura" &&
      entity.attributes.some((attribute) => attribute.name === "prefeitura_id")
    ) {
      dependencies.get(entity.name)?.add("prefeitura");
    }
  }
  for (const relation of modelo.relationships) {
    if (
      relation.foreignKeyOwner &&
      relation.foreignKeyTarget &&
      relation.foreignKeyOwner !== relation.foreignKeyTarget
    ) {
      dependencies
        .get(relation.foreignKeyOwner)
        ?.add(relation.foreignKeyTarget);
    }
  }
  const ordered: string[] = [];
  const remaining = new Set(names);
  while (remaining.size) {
    const ready = [...remaining].filter((name) =>
      [...dependencies.get(name)!].every(
        (dependency) => !remaining.has(dependency),
      ),
    );
    if (!ready.length) {
      ordered.push(...remaining);
      break;
    }
    ready.forEach((name) => {
      remaining.delete(name);
      ordered.push(name);
    });
  }
  return ordered;
}

async function seed() {
  const database = createMockDatabase();
  const relationalRows = database.relational.exportSeed();
  const municipalityIds = [
    ...new Set(database.properties.map((property) => property.municipalityId)),
  ];
  const tenantMap = Object.fromEntries(
    municipalityIds.map((municipalityId) => [
      municipalityId,
      deterministicUuid(municipalityId),
    ]),
  );
  const configuredTenantMap = JSON.parse(
    process.env.API_DATABASE_TENANT_IDS_JSON ?? "{}",
  ) as Record<string, string>;
  for (const [municipalityId, prefeituraId] of Object.entries(tenantMap)) {
    if (
      configuredTenantMap[municipalityId] &&
      configuredTenantMap[municipalityId] !== prefeituraId
    )
      throw new Error(
        `O seed demonstrativo requer ${municipalityId}=${prefeituraId} em API_DATABASE_TENANT_IDS_JSON.`,
      );
  }
  process.env.API_DATABASE_TENANT_IDS_JSON = JSON.stringify({
    ...configuredTenantMap,
    ...tenantMap,
  });
  for (const entityName of topologicalEntities()) {
    const entity = modelo.entities.find(
      (candidate) => candidate.name === entityName,
    )!;
    const primaryFields = entity.attributes
      .filter((attribute) => attribute.primaryKey)
      .map((attribute) => attribute.name);
    const rows =
      relationalRows[entityName as keyof typeof relationalRows] ?? [];
    const persistRow = async (
      client: PrismaExecutor,
      source: Record<string, unknown>,
    ) => {
      const row = normalizeRow(entity, source);
      const uniqueField =
        primaryFields.length === 1
          ? primaryFields[0]!
          : primaryFields.join("_");
      const whereValue =
        primaryFields.length === 1
          ? row[primaryFields[0]!]
          : Object.fromEntries(
              primaryFields.map((field) => [field, row[field]]),
            );
      const scopedModels = client as unknown as PrismaUpsertClient;
      await scopedModels[prismaDelegateName(entityName)]!.upsert({
        where: { [uniqueField]: whereValue },
        create: row,
        update: row,
      });
    };
    if (
      entity.attributes.some((attribute) => attribute.name === "prefeitura_id")
    ) {
      const rowsByMunicipality = new Map<string, Record<string, unknown>[]>();
      for (const source of rows) {
        const municipalityId = String(source.prefeitura_id ?? "");
        const group = rowsByMunicipality.get(municipalityId) ?? [];
        group.push(source);
        rowsByMunicipality.set(municipalityId, group);
      }
      for (const [municipalityId, tenantRows] of rowsByMunicipality) {
        for (let offset = 0; offset < tenantRows.length; offset += 100) {
          const chunk = tenantRows.slice(offset, offset + 100);
          await withPrismaTenant(municipalityId, async (client) => {
            for (const source of chunk) await persistRow(client, source);
          });
        }
      }
    } else {
      for (const source of rows) await persistRow(prisma, source);
    }
  }

  console.info(
    `Seed de demonstração idempotente concluído (${municipalityIds.length} prefeituras).`,
  );
  console.info(
    `Mapa local API_DATABASE_TENANT_IDS_JSON=${JSON.stringify(tenantMap)}`,
  );
}

seed()
  .catch((error: unknown) => {
    console.error("Falha no seed Prisma:", error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
