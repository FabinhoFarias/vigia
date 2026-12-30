#!/usr/bin/env -S node
import type { Contract as Start } from "../../snapshots/0186d907105bd8aa4ee3066966f9eecffaf07c3c3928bf72744b73b8f45711d9/contract";
import startContract from "../../snapshots/0186d907105bd8aa4ee3066966f9eecffaf07c3c3928bf72744b73b8f45711d9/contract.json" with { type: "json" };
import type { Contract as End } from "../../snapshots/fc06aa614ec9f1d7281ddb1c5b57c0b170faeba8bdde7064e4412dcacf05717b/contract";
import endContract from "../../snapshots/fc06aa614ec9f1d7281ddb1c5b57c0b170faeba8bdde7064e4412dcacf05717b/contract.json" with { type: "json" };
import { Migration, MigrationCLI, col } from "@prisma/orm-postgres/migration";

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: "public",
        table: "versao_configuracao_municipal",
        column: col("aprovador_usuario_id", "uuid", {
          codecRef: { codecId: "pg/uuid@1" },
        }),
      }),
      this.addColumn({
        schema: "public",
        table: "versao_configuracao_municipal",
        column: col("autor_usuario_id", "uuid", {
          codecRef: { codecId: "pg/uuid@1" },
        }),
      }),
      this.dropNotNull({
        schema: "public",
        table: "versao_configuracao_municipal",
        column: "aprovador_id",
      }),
      this.dropNotNull({
        schema: "public",
        table: "versao_configuracao_municipal",
        column: "autor_id",
      }),
      this.addForeignKey({
        schema: "public",
        table: "versao_configuracao_municipal",
        foreignKey: {
          name: "versao_configuracao_municipal_aprovador_usuario_id_fkey",
          columns: ["aprovador_usuario_id"],
          references: { schema: "public", table: "usuario", columns: ["id"] },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "versao_configuracao_municipal",
        foreignKey: {
          name: "versao_configuracao_municipal_autor_usuario_id_fkey",
          columns: ["autor_usuario_id"],
          references: { schema: "public", table: "usuario", columns: ["id"] },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
