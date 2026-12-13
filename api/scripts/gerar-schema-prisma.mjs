import { readFile, mkdir, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const apiRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const modelPath = path.join(apiRoot, "database/schema/modelo-relacional.json");
const model = JSON.parse(await readFile(modelPath, "utf8"));
const migrationDirectory = path.join(
  apiRoot,
  "database/prisma/migrations/20261213000100_initial_postgis",
);
const outputSchema = path.join(apiRoot, "database/prisma/schema.prisma");
const outputMigration = path.join(migrationDirectory, "migration.sql");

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

function sqlType(attribute) {
  if (enumSqlTypes[attribute.sourceType])
    return `"${enumSqlTypes[attribute.sourceType]}"`;
  switch (attribute.sourceType) {
    case "UUID":
      return "UUID";
    case "TEXT":
      return "TEXT";
    case "INT":
      return "INTEGER";
    case "BOOLEAN":
      return "BOOLEAN";
    case "JSONB":
      return "JSONB";
    case "NUMERIC":
      return "NUMERIC";
    case "DATE":
      return "DATE";
    case "DATE[]":
      return "DATE[]";
    case "TIMESTAMPTZ":
      return "TIMESTAMPTZ(6)";
    case "DATERANGE":
      return "DATERANGE";
    case "TSTZRANGE":
      return "TSTZRANGE";
    case "GEOMETRY":
    case "GEOMETRY(Point, 4326)":
      return attribute.sourceType === "GEOMETRY(Point, 4326)"
        ? "geometry(Point,4326)"
        : "geometry";
    default:
      throw new Error(`Tipo SQL sem mapeamento: ${attribute.sourceType}`);
  }
}

function quoteIdentifier(value) {
  return `"${value.replaceAll('"', '""')}"`;
}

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

const sql = [
  "-- Schema físico gerado a partir do catálogo lógico. PostgreSQL 16 + PostGIS.",
  "CREATE EXTENSION IF NOT EXISTS postgis;",
  ...Object.entries(model.enums).map(([, values], index) => {
    const enumName = Object.values(enumSqlTypes)[index];
    const literals = values
      .map((value) => `'${value.replaceAll("'", "''")}'`)
      .join(", ");
    return `DO $$ BEGIN CREATE TYPE ${quoteIdentifier(enumName)} AS ENUM (${literals}); EXCEPTION WHEN duplicate_object THEN NULL; END $$;`;
  }),
  ...model.entities.map((entity) => {
    const columns = entity.attributes.map((attribute) => {
      const type = sqlType(attribute);
      const nullable = attribute.nullability === "required" ? " NOT NULL" : "";
      return `  ${quoteIdentifier(attribute.name)} ${type}${nullable}`;
    });
    if (entity.name === "visita") columns.push('  "operation_uuid" UUID');
    const hasTenantColumn = entity.attributes.some(
      (attribute) => attribute.name === "prefeitura_id",
    );
    const hasSingleId = entity.attributes.some(
      (attribute) => attribute.name === "id",
    );
    const primaryFields = entity.attributes
      .filter((attribute) => attribute.primaryKey)
      .map((attribute) => quoteIdentifier(attribute.name));
    if (
      hasTenantColumn &&
      !hasSingleId &&
      !primaryFields.includes(quoteIdentifier("prefeitura_id"))
    )
      primaryFields.unshift(quoteIdentifier("prefeitura_id"));
    columns.push(`  PRIMARY KEY (${primaryFields.join(", ")})`);
    if (hasTenantColumn && hasSingleId)
      columns.push(
        `  UNIQUE (${quoteIdentifier("prefeitura_id")}, ${quoteIdentifier("id")})`,
      );
    for (const unique of uniqueKeys[entity.name] ?? []) {
      if (
        unique.every(
          (column) =>
            column === "operation_uuid" ||
            entity.attributes.some((attribute) => attribute.name === column),
        )
      )
        columns.push(`  UNIQUE (${unique.map(quoteIdentifier).join(", ")})`);
    }
    for (const attribute of entity.attributes) {
      if (
        /^(?:quantidade|qtd_|qtd$|volume_calda|precisao)/i.test(attribute.name)
      )
        columns.push(
          `  CHECK (${quoteIdentifier(attribute.name)} IS NULL OR ${quoteIdentifier(attribute.name)} >= 0)`,
        );
    }
    return `CREATE TABLE IF NOT EXISTS ${quoteIdentifier(entity.name)} (\n${columns.join(",\n")}\n);`;
  }),
  ...model.relationships
    .filter(
      (relationship) =>
        relationship.foreignKeyOwner &&
        relationship.referenceField &&
        relationship.foreignKeyTarget,
    )
    .map((relationship) => {
      const source = entityByName.get(relationship.foreignKeyOwner);
      const target = entityByName.get(relationship.foreignKeyTarget);
      if (!source || !target) return "";
      const hasSourceTenant = source.attributes.some(
        (attribute) => attribute.name === "prefeitura_id",
      );
      const hasTargetTenant = target.attributes.some(
        (attribute) => attribute.name === "prefeitura_id",
      );
      const local =
        hasSourceTenant && hasTargetTenant
          ? ["prefeitura_id", relationship.referenceField]
          : [relationship.referenceField];
      const remote =
        hasSourceTenant && hasTargetTenant ? ["prefeitura_id", "id"] : ["id"];
      const constraint =
        `fk_${relationship.foreignKeyOwner}_${relationship.referenceField}`.slice(
          0,
          60,
        );
      return `DO $$ BEGIN ALTER TABLE ${quoteIdentifier(relationship.foreignKeyOwner)} ADD CONSTRAINT ${quoteIdentifier(constraint)} FOREIGN KEY (${local.map(quoteIdentifier).join(", ")}) REFERENCES ${quoteIdentifier(relationship.foreignKeyTarget)} (${remote.map(quoteIdentifier).join(", ")}) ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;`;
    })
    .filter(Boolean),
  ...tenantEntities
    .filter((entity) => entity.name !== "prefeitura")
    .map((entity) => {
      const constraint = `fk_${entity.name}_prefeitura_id`.slice(0, 60);
      return `DO $$ BEGIN ALTER TABLE ${quoteIdentifier(entity.name)} ADD CONSTRAINT ${quoteIdentifier(constraint)} FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;`;
    }),
  ...model.entities.flatMap((entity) =>
    entity.attributes
      .filter((attribute) =>
        ["GEOMETRY", "GEOMETRY(Point, 4326)"].includes(attribute.sourceType),
      )
      .map(
        (attribute) =>
          `CREATE INDEX IF NOT EXISTS ${quoteIdentifier(`gist_${entity.name}_${attribute.name}`.slice(0, 60))} ON ${quoteIdentifier(entity.name)} USING GIST (${quoteIdentifier(attribute.name)});`,
      ),
  ),
  ...tenantEntities.flatMap((entity) => {
    const table = quoteIdentifier(entity.name);
    const policy = quoteIdentifier(`tenant_scope_${entity.name}`.slice(0, 60));
    return [
      `ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;`,
      `ALTER TABLE ${table} FORCE ROW LEVEL SECURITY;`,
      `DROP POLICY IF EXISTS ${policy} ON ${table};`,
      `CREATE POLICY ${policy} ON ${table} USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);`,
    ];
  }),
  `CREATE OR REPLACE FUNCTION impedir_ciclo_unidade_organizacional() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.unidade_pai_id IS NULL THEN RETURN NEW; END IF; IF NEW.unidade_pai_id = NEW.id THEN RAISE EXCEPTION 'Ciclo na hierarquia de unidade organizacional' USING ERRCODE = '23514'; END IF; IF EXISTS (WITH RECURSIVE ancestrais(id, unidade_pai_id) AS (SELECT id, unidade_pai_id FROM unidade_organizacional WHERE id = NEW.unidade_pai_id AND prefeitura_id = NEW.prefeitura_id UNION SELECT u.id, u.unidade_pai_id FROM unidade_organizacional u JOIN ancestrais a ON u.id = a.unidade_pai_id AND u.prefeitura_id = NEW.prefeitura_id) SELECT 1 FROM ancestrais WHERE id = NEW.id) THEN RAISE EXCEPTION 'Ciclo na hierarquia de unidade organizacional' USING ERRCODE = '23514'; END IF; RETURN NEW; END $$;`,
  "DROP TRIGGER IF EXISTS trg_impedir_ciclo_unidade_organizacional ON unidade_organizacional;",
  "CREATE TRIGGER trg_impedir_ciclo_unidade_organizacional BEFORE INSERT OR UPDATE OF unidade_pai_id ON unidade_organizacional FOR EACH ROW EXECUTE FUNCTION impedir_ciclo_unidade_organizacional();",
  `CREATE OR REPLACE FUNCTION impedir_ciclo_retorno_visita() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.retorno_de_visita_id IS NULL THEN RETURN NEW; END IF; IF NEW.retorno_de_visita_id = NEW.id THEN RAISE EXCEPTION 'Ciclo na cadeia de retorno de visita' USING ERRCODE = '23514'; END IF; IF EXISTS (WITH RECURSIVE cadeia(id, retorno_de_visita_id) AS (SELECT id, retorno_de_visita_id FROM visita WHERE id = NEW.retorno_de_visita_id AND prefeitura_id = NEW.prefeitura_id UNION SELECT v.id, v.retorno_de_visita_id FROM visita v JOIN cadeia c ON v.id = c.retorno_de_visita_id AND v.prefeitura_id = NEW.prefeitura_id WHERE v.retorno_de_visita_id IS NOT NULL) SELECT 1 FROM cadeia WHERE id = NEW.id) THEN RAISE EXCEPTION 'Ciclo na cadeia de retorno de visita' USING ERRCODE = '23514'; END IF; RETURN NEW; END $$;`,
  "DROP TRIGGER IF EXISTS trg_impedir_ciclo_retorno_visita ON visita;",
  "CREATE TRIGGER trg_impedir_ciclo_retorno_visita BEFORE INSERT OR UPDATE OF retorno_de_visita_id ON visita FOR EACH ROW EXECUTE FUNCTION impedir_ciclo_retorno_visita();",
].join("\n\n");

await mkdir(migrationDirectory, { recursive: true });
await writeFile(outputSchema, `${schema}\n`);
await writeFile(outputMigration, `${sql}\n`);
execFileSync(
  path.join(apiRoot, "node_modules/.bin/prisma"),
  ["format", "--schema", outputSchema],
  { cwd: apiRoot, stdio: "inherit" },
);
console.log(`Schema Prisma gerado para ${model.entities.length} entidades.`);
