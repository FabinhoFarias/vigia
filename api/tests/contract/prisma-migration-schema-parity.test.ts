import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const apiRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);

test("migrações Prisma 8 cobrem schema, PostGIS, checks e RLS", async () => {
  const migrationsDirectory = path.join(
    apiRoot,
    "database/prisma/migrations-v8/app",
  );
  const [schema, migrationEntries] = await Promise.all([
    readFile(path.join(apiRoot, "database/prisma/schema.prisma"), "utf8"),
    readdir(migrationsDirectory, { withFileTypes: true }),
  ]);
  const migrationDirectories = migrationEntries
    .filter((entry) => entry.isDirectory() && /^\d{8}T\d{4}_/.test(entry.name))
    .map((entry) => entry.name);
  const migration = (
    await Promise.all(
      migrationDirectories.sort().map(async (directory) => {
        const migrationFile = await readFile(
          path.join(migrationsDirectory, directory, "ops.json"),
          "utf8",
        );
        return JSON.parse(migrationFile) as Array<{
          label: string;
          execute: Array<{ sql: string }>;
        }>;
      }),
    )
  ).flat();
  const migrationText = migration
    .flatMap((operation) => operation.execute.map(({ sql }) => sql))
    .join("\n");

  const enums = [
    ...schema.matchAll(/^[ \t]*enum[ \t]+(\w+)[ \t]*\{([\s\S]*?)^[ \t]*\}/gm),
  ];
  const enumNames = new Set(enums.map(([, name]) => name));
  const models = [
    ...schema.matchAll(/^[ \t]*model[ \t]+(\w+)[ \t]*\{([\s\S]*?)^[ \t]*\}/gm),
  ].map(([, model, body]) => ({
    model,
    body,
    table: body.match(/@@map\("([^"]+)"\)/)?.[1] ?? model,
  }));
  const scalarTypes = new Set([
    ...enumNames,
    "String",
    "Int",
    "BigInt",
    "Float",
    "Decimal",
    "Boolean",
    "DateTime",
    "Json",
    "Bytes",
    "Unsupported",
  ]);
  const createdTables = new Set(
    migration
      .filter((operation) => operation.label.startsWith('Create table "'))
      .map((operation) => operation.label.match(/Create table "([^"]+)"/)?.[1])
      .filter((table): table is string => Boolean(table)),
  );
  const tableOrigins = new Map(
    [...createdTables].map((table) => [table, table] as const),
  );
  for (const operation of migration) {
    for (const { sql } of operation.execute) {
      const rename = sql.match(
        /ALTER TABLE "public"\."([^"]+)" RENAME TO "([^"]+)"/,
      );
      if (!rename) continue;
      const [, previousName, nextName] = rename;
      const origin = tableOrigins.get(previousName!);
      if (!origin) continue;
      tableOrigins.delete(previousName!);
      tableOrigins.set(nextName!, origin);
    }
  }
  const migrationTables = new Set(tableOrigins.keys());
  const schemaTables = models.map(({ table }) => table).sort();

  assert.deepEqual([...migrationTables].sort(), schemaTables);
  for (const [, enumName, body] of enums) {
    const tableName = body.match(/@@map\("([^"]+)"\)/)?.[1] ?? enumName;
    assert.ok(
      migrationText.includes(`AS ENUM`),
      `enum ${enumName} (${tableName}) precisa existir na migration`,
    );
    assert.ok(
      migration.some((operation) =>
        operation.label.includes(`Create enum type "${tableName}"`),
      ),
      `enum ${enumName} (${tableName}) precisa existir na migration`,
    );
  }

  for (const { model, body, table } of models) {
    const originalTable = tableOrigins.get(table) ?? table;
    const createTable = migration.find((operation) =>
      operation.label.includes(`Create table "${originalTable}"`),
    )?.execute[0]?.sql;
    assert.ok(
      createTable,
      `model ${model} precisa ter DDL para ${table} (origem ${originalTable})`,
    );

    for (const line of body.split("\n")) {
      const field = line.match(/^\s*(\w+)\s+([A-Za-z_]\w*)\b/);
      if (!field || !scalarTypes.has(field[2])) continue;
      const column = line.match(/@map\("([^"]+)"\)/)?.[1] ?? field[1];
      assert.ok(
        createTable.includes(`"${column}"`) ||
          migration.some((operation) =>
            operation.execute.some(
              ({ sql }) =>
                sql.includes(`"${column}"`) &&
                (operation.label === `Add column "${column}" to "${table}"` ||
                  (sql.includes("RENAME COLUMN") &&
                    sql.includes(`"${originalTable}"`))),
            ),
          ),
        `${model}.${field[1]} precisa existir como coluna ${table}.${column}`,
      );
    }

    if (/^\s*prefeitura_id\s+/m.test(body)) {
      assert.ok(
        migration.some(
          (operation) =>
            operation.label === `Enable row-level security on "${table}"`,
        ) ||
          migration.some(
            (operation) =>
              operation.label ===
              `Enable row-level security on "${originalTable}"`,
          ),
        `${table} precisa habilitar RLS`,
      );
      assert.ok(
        migration.some(
          (operation) =>
            operation.label === `Force row-level security on ${table}`,
        ) ||
          migration.some(
            (operation) =>
              operation.label ===
              `Force row-level security on ${originalTable}`,
          ),
        `${table} precisa forçar RLS`,
      );
      assert.ok(
        migration.some(
          (operation) =>
            operation.label.startsWith(
              `Create RLS policy "tenant_scope_${table}_`,
            ) &&
            operation.execute.some(({ sql }) =>
              sql.includes(`CREATE POLICY "tenant_scope_${table}_`),
            ),
        ) ||
          migration.some(
            (operation) =>
              operation.label.startsWith(
                `Create RLS policy "tenant_scope_${originalTable}_`,
              ) &&
              migration.some((renamedPolicy) =>
                renamedPolicy.execute.some(({ sql }) =>
                  sql.includes(`RENAME TO "tenant_scope_${table}_`),
                ),
              ),
          ),
        `${table} precisa de política tenant_scope`,
      );
    }
  }

  assert.ok(migrationText.includes('CREATE EXTENSION IF NOT EXISTS "postgis"'));
  for (const index of [
    "gist_bairro_geometria",
    "gist_quarteirao_geometria",
    "gist_versao_unidade_territorial_geometria",
    "gist_visita_posicao",
    "gist_ocorrencia_geometria",
  ])
    assert.ok(migrationText.includes(`CREATE INDEX "${index}"`));
  for (const constraint of [
    "ck_visita_precisao_nonnegative",
    "ck_aplicacao_produto_quantidade_consumida_nonnegative",
  ])
    assert.ok(migrationText.includes(`ADD CONSTRAINT "${constraint}"`));
  assert.ok(migrationText.includes("impedir_ciclo_unidade_organizacional"));
  assert.ok(migrationText.includes("impedir_ciclo_retorno_visita"));
});
