#!/usr/bin/env -S node
import type { Contract as End } from "../../snapshots/0186d907105bd8aa4ee3066966f9eecffaf07c3c3928bf72744b73b8f45711d9/contract";
import endContract from "../../snapshots/0186d907105bd8aa4ee3066966f9eecffaf07c3c3928bf72744b73b8f45711d9/contract.json" with { type: "json" };
import type { Contract as Start } from "../../snapshots/d71145dd6acaa5ea7224f9b10ef85e4c32d5ee8932853c7133d97fb2a1d1e2a9/contract";
import startContract from "../../snapshots/d71145dd6acaa5ea7224f9b10ef85e4c32d5ee8932853c7133d97fb2a1d1e2a9/contract.json" with { type: "json" };
import { Migration, MigrationCLI } from "@prisma/orm-postgres/migration";

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      ...this.renameTable({
        schema: "public",
        table: "configuracao_email_institucional",
        to: "configuracao_institucional_prefeitura",
      }),
      this.dropIndex({
        schema: "public",
        table: "configuracao_institucional_prefeitura",
        index: "configuracao_email_institucional_prefeitura_id_key",
      }),
      this.createIndex({
        schema: "public",
        table: "configuracao_institucional_prefeitura",
        index: "configuracao_institucional_prefeitura_prefeitura_id_key",
        columns: ["prefeitura_id"],
        extras: { unique: true },
      }),
      this.renameRlsPolicy({
        schema: "public",
        table: "configuracao_institucional_prefeitura",
        from: "tenant_scope_configuracao_email_institucional_3f56d175",
        to: "tenant_scope_configuracao_institucional_prefeitura_3f56d175",
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
