#!/usr/bin/env -S node
import type { Contract as End } from "../../snapshots/8bafd229399a2ecd9c38ac8a4cc7c20511f0db8f6cba0b299cf2588dfb2880c0/contract";
import endContract from "../../snapshots/8bafd229399a2ecd9c38ac8a4cc7c20511f0db8f6cba0b299cf2588dfb2880c0/contract.json" with { type: "json" };
import type { Contract as Start } from "../../snapshots/9f4d5349b976e4d73d6bcb2fd777ac4d78c3d3ea0c2442505b97a36f8c5c66f5/contract";
import startContract from "../../snapshots/9f4d5349b976e4d73d6bcb2fd777ac4d78c3d3ea0c2442505b97a36f8c5c66f5/contract.json" with { type: "json" };
import {
  Migration,
  MigrationCLI,
  col,
  primaryKey,
  rawSql,
  sql,
} from "@prisma/orm-postgres/migration";

function sqlOperation(input: { id: string; label: string; sql: string }) {
  return rawSql({
    id: input.id,
    label: input.label,
    operationClass: "additive",
    target: {
      id: "postgres",
      details: {
        schema: "public",
        objectType: "table",
        name: "tenant_host_directory",
      },
    },
    precheck: [],
    execute: [{ description: input.label, sql: input.sql }],
    postcheck: [],
  });
}

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: "public",
        table: "tenant_host_directory",
        columns: [
          col("app_url", "text", {
            notNull: true,
            codecRef: { codecId: "pg/text@1" },
          }),
          col("plataforma_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
        ],
        constraints: [primaryKey(["prefeitura_id"])],
      }),
      this.addUnique({
        schema: "public",
        table: "tenant_host_directory",
        constraint: "tenant_host_directory_app_url_key",
        columns: ["app_url"],
      }),
      this.createIndex({
        schema: "public",
        table: "tenant_host_directory",
        index: "tenant_host_directory_plataforma_id_idx",
        columns: ["plataforma_id"],
      }),
      this.addForeignKey({
        schema: "public",
        table: "tenant_host_directory",
        foreignKey: {
          name: "tenant_host_directory_plataforma_id_fkey",
          columns: ["plataforma_id"],
          references: {
            schema: "public",
            table: "plataforma",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "tenant_host_directory",
        foreignKey: {
          name: "tenant_host_directory_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.enableRowLevelSecurity({
        schema: "public",
        table: "tenant_host_directory",
      }),
      sqlOperation({
        id: "backfill.tenant_host_directory",
        label:
          "Backfill tenant host directory from institutional configuration",
        sql: `INSERT INTO public.tenant_host_directory (prefeitura_id, plataforma_id, app_url)
SELECT prefeitura.id, prefeitura.plataforma_id, configuracao.app_url
FROM public.configuracao_institucional_prefeitura AS configuracao
JOIN public.prefeitura AS prefeitura ON prefeitura.id = configuracao.prefeitura_id
WHERE nullif(btrim(configuracao.app_url), '') IS NOT NULL
ON CONFLICT (prefeitura_id) DO UPDATE
SET plataforma_id = EXCLUDED.plataforma_id, app_url = EXCLUDED.app_url`,
      }),
      sqlOperation({
        id: "forceRowLevelSecurity.tenant_host_directory",
        label: "Force row-level security on tenant_host_directory",
        sql: "ALTER TABLE public.tenant_host_directory FORCE ROW LEVEL SECURITY",
      }),
      this.createRlsPolicy({
        schema: "public",
        table: "tenant_host_directory",
        policy: {
          naming: {
            kind: "wire",
            prefix: "host_directory_lookup",
            hash: "86b58e11",
          },
          tableName: "tenant_host_directory",
          namespaceId: "public",
          operation: "select",
          roles: ["vigia_app"],
          using: sql`true`,
          permissive: true,
        },
      }),
      this.createRlsPolicy({
        schema: "public",
        table: "tenant_host_directory",
        policy: {
          naming: {
            kind: "wire",
            prefix: "tenant_scope_tenant_host_directory",
            hash: "b0c3315e",
          },
          tableName: "tenant_host_directory",
          namespaceId: "public",
          operation: "all",
          roles: ["vigia_app"],
          using: sql`prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid`,
          withCheck: sql`prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid`,
          permissive: true,
        },
      }),
      sqlOperation({
        id: "grantApplicationRole.tenant_host_directory",
        label: "Grant tenant host directory access to vigia_app",
        sql: "GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.tenant_host_directory TO vigia_app",
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
