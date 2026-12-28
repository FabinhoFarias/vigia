#!/usr/bin/env -S node
import type { Contract as Start } from "../../snapshots/6013e554762a0aed5ff8eef58f30fbfde64c02df794db476d597b15f5fe1b39c/contract";
import startContract from "../../snapshots/6013e554762a0aed5ff8eef58f30fbfde64c02df794db476d597b15f5fe1b39c/contract.json" with { type: "json" };
import type { Contract as End } from "../../snapshots/975cfe14d37ee0ff48c3c3a148cffd4a449baf547057ede742f5993f10c6ca02/contract";
import endContract from "../../snapshots/975cfe14d37ee0ff48c3c3a148cffd4a449baf547057ede742f5993f10c6ca02/contract.json" with { type: "json" };
import {
  Migration,
  MigrationCLI,
  col,
  fn,
  lit,
  primaryKey,
  rawSql,
  sql,
} from "@prisma/orm-postgres/migration";

const tenantPredicate = `prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid`;

function forceRowLevelSecurity(table: string) {
  return rawSql({
    id: `forceRowLevelSecurity.${table}`,
    label: `Force row-level security on ${table}`,
    operationClass: "additive",
    target: {
      id: "postgres",
      details: { schema: "public", objectType: "table", name: table },
    },
    precheck: [],
    execute: [
      {
        description: `force row-level security on ${table}`,
        sql: `ALTER TABLE "public"."${table}" FORCE ROW LEVEL SECURITY`,
      },
    ],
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
        table: "configuracao_email_institucional",
        columns: [
          col("app_url", "text", {
            notNull: true,
            codecRef: { codecId: "pg/text@1" },
          }),
          col("brand_color", "text", {
            notNull: true,
            default: lit("#006B4F"),
            codecRef: { codecId: "pg/text@1" },
          }),
          col("brand_name", "text", {
            notNull: true,
            codecRef: { codecId: "pg/text@1" },
          }),
          col("created_at", "timestamptz(6)", {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("provider", "text", {
            notNull: true,
            default: lit("BREVO"),
            codecRef: { codecId: "pg/text@1" },
          }),
          col("provider_secret_ciphertext", "text", {
            codecRef: { codecId: "pg/text@1" },
          }),
          col("sender_email_encrypted", "text", {
            notNull: true,
            codecRef: { codecId: "pg/text@1" },
          }),
          col("sender_email_lookup_hash", "text", {
            notNull: true,
            codecRef: { codecId: "pg/text@1" },
          }),
          col("sender_name", "text", {
            notNull: true,
            codecRef: { codecId: "pg/text@1" },
          }),
          col("support_email_encrypted", "text", {
            codecRef: { codecId: "pg/text@1" },
          }),
          col("updated_at", "timestamptz(6)", {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "outbox_email",
        columns: [
          col("attempt_count", "int4", {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: "pg/int4@1" },
          }),
          col("created_at", "timestamptz(6)", {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("last_error", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("provider_message_id", "text", {
            codecRef: { codecId: "pg/text@1" },
          }),
          col("purpose", "text", {
            notNull: true,
            codecRef: { codecId: "pg/text@1" },
          }),
          col("recipient_email_encrypted", "text", {
            notNull: true,
            codecRef: { codecId: "pg/text@1" },
          }),
          col("recipient_lookup_hash", "text", {
            notNull: true,
            codecRef: { codecId: "pg/text@1" },
          }),
          col("sent_at", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("status", "text", {
            notNull: true,
            codecRef: { codecId: "pg/text@1" },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.addColumn({
        schema: "public",
        table: "vinculo_usuario",
        column: col("email_encrypted", "text", {
          codecRef: { codecId: "pg/text@1" },
        }),
      }),
      this.addColumn({
        schema: "public",
        table: "vinculo_usuario",
        column: col("auth_version", "int4", {
          notNull: true,
          default: lit(1),
          codecRef: { codecId: "pg/int4@1" },
        }),
      }),
      this.addColumn({
        schema: "public",
        table: "usuario",
        column: col("is_platform_admin", "bool", {
          notNull: true,
          default: lit(false),
          codecRef: { codecId: "pg/bool@1" },
        }),
      }),
      this.addColumn({
        schema: "public",
        table: "vinculo_usuario",
        column: col("email_lookup_hash", "text", {
          codecRef: { codecId: "pg/text@1" },
        }),
      }),
      this.addColumn({
        schema: "public",
        table: "vinculo_usuario",
        column: col("failed_login_attempts", "int4", {
          notNull: true,
          default: lit(0),
          codecRef: { codecId: "pg/int4@1" },
        }),
      }),
      this.addColumn({
        schema: "public",
        table: "vinculo_usuario",
        column: col("locked_until", "timestamptz(6)", {
          codecRef: {
            codecId: "pg/timestamptz-date@1",
            typeParams: { precision: 6 },
          },
        }),
      }),
      this.addColumn({
        schema: "public",
        table: "vinculo_usuario",
        column: col("must_change_password", "bool", {
          notNull: true,
          default: lit(true),
          codecRef: { codecId: "pg/bool@1" },
        }),
      }),
      this.addColumn({
        schema: "public",
        table: "vinculo_usuario",
        column: col("password_changed_at", "timestamptz(6)", {
          codecRef: {
            codecId: "pg/timestamptz-date@1",
            typeParams: { precision: 6 },
          },
        }),
      }),
      this.addColumn({
        schema: "public",
        table: "vinculo_usuario",
        column: col("password_hash", "text", {
          codecRef: { codecId: "pg/text@1" },
        }),
      }),
      this.addColumn({
        schema: "public",
        table: "vinculo_usuario",
        column: col("temp_password_expires_at", "timestamptz(6)", {
          codecRef: {
            codecId: "pg/timestamptz-date@1",
            typeParams: { precision: 6 },
          },
        }),
      }),
      this.createIndex({
        schema: "public",
        table: "configuracao_email_institucional",
        index: "configuracao_email_institucional_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "configuracao_email_institucional",
        index: "configuracao_email_institucional_prefeitura_id_key",
        columns: ["prefeitura_id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "outbox_email",
        index: "outbox_email_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "outbox_email",
        index: "outbox_email_prefeitura_id_recipient_lookup_hash_idx",
        columns: ["prefeitura_id", "recipient_lookup_hash"],
      }),
      this.createIndex({
        schema: "public",
        table: "outbox_email",
        index: "outbox_email_prefeitura_id_status_created_at_idx",
        columns: ["prefeitura_id", "status", "created_at"],
      }),
      this.createIndex({
        schema: "public",
        table: "vinculo_usuario",
        index: "vinculo_usuario_prefeitura_id_email_lookup_hash_key",
        columns: ["prefeitura_id", "email_lookup_hash"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "vinculo_usuario",
        index: "vinculo_usuario_prefeitura_id_locked_until_idx",
        columns: ["prefeitura_id", "locked_until"],
      }),
      this.addForeignKey({
        schema: "public",
        table: "configuracao_email_institucional",
        foreignKey: {
          name: "configuracao_email_institucional_prefeitura_id_fkey",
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
      this.addForeignKey({
        schema: "public",
        table: "outbox_email",
        foreignKey: {
          name: "outbox_email_prefeitura_id_fkey",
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
      ...(
        ["configuracao_email_institucional", "outbox_email"] as const
      ).flatMap((table) => [
        this.enableRowLevelSecurity({ schema: "public", table }),
        forceRowLevelSecurity(table),
        this.createRlsPolicy({
          schema: "public",
          table,
          policy: {
            naming: {
              kind: "wire",
              prefix: `tenant_scope_${table}`,
              hash: "3f56d175",
            },
            namespaceId: "public",
            tableName: table,
            operation: "all",
            roles: ["PUBLIC"],
            permissive: true,
            using: tenantPredicate,
            withCheck: tenantPredicate,
          },
        }),
        rawSql({
          id: `grantApplicationRole.${table}`,
          label: `Grant table access to vigia_app for ${table}`,
          operationClass: "additive",
          target: {
            id: "postgres",
            details: { schema: "public", objectType: "table", name: table },
          },
          precheck: [],
          execute: [
            {
              description: `grant table access to vigia_app for ${table}`,
              sql: `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."${table}" TO vigia_app`,
            },
          ],
          postcheck: [],
        }),
      ]),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
