#!/usr/bin/env -S node
import type { Contract as Start } from "../../snapshots/975cfe14d37ee0ff48c3c3a148cffd4a449baf547057ede742f5993f10c6ca02/contract";
import startContract from "../../snapshots/975cfe14d37ee0ff48c3c3a148cffd4a449baf547057ede742f5993f10c6ca02/contract.json" with { type: "json" };
import type { Contract as End } from "../../snapshots/d71145dd6acaa5ea7224f9b10ef85e4c32d5ee8932853c7133d97fb2a1d1e2a9/contract";
import endContract from "../../snapshots/d71145dd6acaa5ea7224f9b10ef85e4c32d5ee8932853c7133d97fb2a1d1e2a9/contract.json" with { type: "json" };
import {
  Migration,
  MigrationCLI,
  col,
  fn,
  sql,
} from "@prisma/orm-postgres/migration";

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      ...this.renameColumn({
        schema: "public",
        table: "configuracao_email_institucional",
        column: "id",
        to: "configuracao_email_id",
      }),
      this.dropIndex({
        schema: "public",
        table: "configuracao_email_institucional",
        index: "configuracao_email_institucional_prefeitura_id_id_key",
      }),
      this.setDefault({
        schema: "public",
        table: "configuracao_email_institucional",
        column: col("configuracao_email_id", "uuid", {
          default: fn(sql`gen_random_uuid()`),
          codecRef: { codecId: "pg/uuid@1" },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
