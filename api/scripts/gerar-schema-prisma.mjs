import { readFile, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const apiRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const modelPath = path.join(apiRoot, "database/schema/modelo-relacional.json");
const model = JSON.parse(await readFile(modelPath, "utf8"));
const outputSchema = path.join(apiRoot, "database/prisma/schema.prisma");
const existingSchema = await readFile(outputSchema, "utf8").catch(() => "");
if (existingSchema.startsWith("// use prisma-8")) {
  throw new Error(
    "schema.prisma agora é o contrato Prisma 8 canônico. Use `npm run prisma:generate`; não regenere o arquivo a partir do modelo legado.",
  );
}

const snakeToPascal = (value) =>
  value
    .split("_")
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join("");

const enumNames = Object.keys(model.enums);
const enumFields = new Map(
  model.entities.map((entity) => [
    entity.name,
    new Map(
      entity.attributes
        .filter((attribute) => enumNames.includes(attribute.sourceType))
        .map((attribute) => [attribute.name, attribute.sourceType]),
    ),
  ]),
);
const relationDefinitions = model.relationships.filter(
  (relationship) =>
    relationship.foreignKeyOwner &&
    relationship.referenceField &&
    relationship.foreignKeyTarget,
);

function prismaType(entityName, attribute) {
  const enumType = enumFields.get(entityName)?.get(attribute.name);
  if (enumType) return enumType;
  switch (attribute.sourceType) {
    case "UUID":
      return "String @db.Uuid";
    case "TEXT":
      return "String @db.Text";
    case "INT":
      return "Int";
    case "BOOLEAN":
      return "Boolean";
    case "JSONB":
      return "Json @db.JsonB";
    case "NUMERIC":
      return "Decimal";
    case "DATE":
      return "DateTime @db.Date";
    case "DATE[]":
      return 'Unsupported("date[]")';
    case "TIMESTAMPTZ":
      return "DateTime @db.Timestamptz(6)";
    case "DATERANGE":
      return 'Unsupported("daterange")';
    case "TSTZRANGE":
      return 'Unsupported("tstzrange")';
    case "GEOMETRY":
      return 'Unsupported("geometry")';
    case "GEOMETRY(Point, 4326)":
      return 'Unsupported("geometry(Point,4326)")';
    default:
      throw new Error(
        `Tipo lógico sem mapeamento Prisma: ${entityName}.${attribute.name} (${attribute.sourceType})`,
      );
  }
}

const uniqueKeys = {
  prefeitura: [["identificador_institucional"]],
  unidade_organizacional: [["prefeitura_id", "codigo"]],
  municipio: [["codigo_ibge"]],
  usuario: [["identidade_externa"]],
  vinculo_usuario: [["prefeitura_id", "usuario_id"]],
  bairro: [["prefeitura_id", "codigo"]],
  quarteirao: [["prefeitura_id", "bairro_id", "codigo_numero"]],
  unidade_territorial: [["prefeitura_id", "tipo", "codigo_local"]],
  versao_unidade_territorial: [["prefeitura_id", "territorio_id", "versao"]],
  imovel: [["prefeitura_id", "codigo_local"]],
  versao_cadastro_imovel: [["prefeitura_id", "imovel_id", "versao"]],
  associacao_imovel_territorio: [
    ["prefeitura_id", "imovel_versao_id", "territorio_versao_id"],
  ],
  ciclo: [["prefeitura_id", "periodo_inicio", "periodo_fim"]],
  planejamento: [
    [
      "prefeitura_id",
      "unidade_responsavel_id",
      "ciclo_id",
      "modalidade_versao_id",
      "territorio_id",
    ],
  ],
  atribuicao: [["prefeitura_id", "planejamento_id", "responsavel_id"]],
  item_planejamento: [["prefeitura_id", "planejamento_id", "imovel_id"]],
  visita: [["prefeitura_id", "operation_uuid"]],
  produto_insumo: [["prefeitura_id", "codigo"]],
};

const entityByName = new Map(
  model.entities.map((entity) => [entity.name, entity]),
);
const tenantEntities = model.entities.filter((entity) =>
  entity.attributes.some((attribute) => attribute.name === "prefeitura_id"),
);
const enumSqlTypes = {
  STATUS_OPERACIONAL: "status_operacional",
  STATUS_PLANEJAMENTO: "status_planejamento",
  STATUS_EXPEDIENTE: "status_expediente",
  STATUS_CONTEUDO_VISITA: "status_conteudo_visita",
  STATUS_TRATATIVA: "status_tratativa",
  STATUS_ENCAMINHAMENTO: "status_encaminhamento",
  STATUS_COMPARTILHAMENTO: "status_compartilhamento",
  STATUS_ENVIO_ANEXO: "status_envio_anexo",
};

const schema = [
  "// Gerado de database/schema/modelo-relacional.json por scripts/gerar-schema-prisma.mjs.",
  "// Edite o PUML e o catálogo lógico como fonte de verdade; não edite este arquivo à mão.",
  'generator client {\n  provider = "prisma-client-js"\n}',
  'datasource db {\n  provider  = "postgresql"\n  url       = env("DATABASE_URL")\n  directUrl = env("MIGRATION_DATABASE_URL")\n}',
  ...Object.entries(model.enums).map(
    ([name, values], index) =>
      `enum ${name} {\n${values.map((value) => `  ${value}`).join("\n")}\n  @@map("${Object.values(enumSqlTypes)[index]}")\n}`,
  ),
  ...model.entities.map((entity) => {
    const fields = entity.attributes.map((attribute) => {
      const mappedType = prismaType(entity.name, attribute);
      const optional = attribute.nullability === "required" ? "" : "?";
      const primary =
        attribute.primaryKey &&
        entity.attributes.filter((field) => field.primaryKey).length === 1
          ? " @id"
          : "";
      const [baseType, ...nativeTypes] = mappedType.split(" @");
      return `  ${attribute.name} ${baseType}${optional}${nativeTypes.map((nativeType) => ` @${nativeType}`).join("")}${primary}`;
    });
    for (const relationship of relationDefinitions) {
      const owner = relationship.foreignKeyOwner;
      const target = relationship.foreignKeyTarget;
      const relationName = `rel_${relationship.id}`;
      if (owner === entity.name) {
        const fk = entity.attributes.find(
          (attribute) => attribute.name === relationship.referenceField,
        );
        const optional = fk?.nullability === "required" ? "" : "?";
        const targetHasTenant = entityByName
          .get(target)
          ?.attributes.some((attribute) => attribute.name === "prefeitura_id");
        const sourceHasTenant = entity.attributes.some(
          (attribute) => attribute.name === "prefeitura_id",
        );
        const tenantScoped = targetHasTenant && sourceHasTenant;
        const localFields = tenantScoped
          ? `prefeitura_id, ${relationship.referenceField}`
          : relationship.referenceField;
        const targetFields = tenantScoped ? "prefeitura_id, id" : "id";
        fields.push(
          `  relation_${relationship.id} ${snakeToPascal(target)}${optional} @relation("${relationName}", fields: [${localFields}], references: [${targetFields}], onDelete: Restrict, onUpdate: Restrict)`,
        );
      }
      if (target === entity.name) {
        fields.push(
          `  inverse_${relationship.id} ${snakeToPascal(owner)}[] @relation("${relationName}")`,
        );
      }
    }
    if (
      entity.name !== "prefeitura" &&
      entity.attributes.some((attribute) => attribute.name === "prefeitura_id")
    ) {
      fields.push(
        `  prefeitura Prefeitura @relation("tenant_${entity.name}", fields: [prefeitura_id], references: [id], onDelete: Restrict, onUpdate: Restrict)`,
      );
    }
    if (entity.name === "prefeitura") {
      for (const tenantEntity of tenantEntities) {
        if (tenantEntity.name === "prefeitura") continue;
        fields.push(
          `  tenant_${tenantEntity.name} ${snakeToPascal(tenantEntity.name)}[] @relation("tenant_${tenantEntity.name}")`,
        );
      }
    }
    if (entity.name === "visita")
      fields.push("  operation_uuid String? @db.Uuid");
    const hasTenantColumn = entity.attributes.some(
      (attribute) => attribute.name === "prefeitura_id",
    );
    const hasSingleId = entity.attributes.some(
      (attribute) => attribute.name === "id",
    );
    const primaryFields = entity.attributes
      .filter((attribute) => attribute.primaryKey)
      .map((attribute) => attribute.name);
    if (
      hasTenantColumn &&
      !hasSingleId &&
      !primaryFields.includes("prefeitura_id")
    )
      primaryFields.unshift("prefeitura_id");
    if (primaryFields.length > 1)
      fields.push(`  @@id([${primaryFields.join(", ")}])`);
    if (hasTenantColumn) {
      fields.push("  @@index([prefeitura_id])");
      if (hasSingleId) fields.push("  @@unique([prefeitura_id, id])");
    }
    for (const columns of uniqueKeys[entity.name] ?? []) {
      if (
        columns.every(
          (column) =>
            column === "operation_uuid" ||
            entity.attributes.some((attribute) => attribute.name === column),
        )
      )
        fields.push(`  @@unique([${columns.join(", ")}])`);
    }
    fields.push(`  @@map("${entity.name}")`);
    return `model ${snakeToPascal(entity.name)} {\n${fields.join("\n")}\n}`;
  }),
].join("\n\n");

await writeFile(outputSchema, `${schema}\n`);
execFileSync(
  path.join(apiRoot, "node_modules/.bin/prisma"),
  ["contract", "emit", "--config", "prisma.config.ts"],
  { cwd: apiRoot, stdio: "inherit" },
);
console.log(`Schema Prisma gerado para ${model.entities.length} entidades.`);
