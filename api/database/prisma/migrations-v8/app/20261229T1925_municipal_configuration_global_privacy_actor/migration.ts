#!/usr/bin/env -S node
import type { Contract as End } from "../../snapshots/9f4d5349b976e4d73d6bcb2fd777ac4d78c3d3ea0c2442505b97a36f8c5c66f5/contract";
import endContract from "../../snapshots/9f4d5349b976e4d73d6bcb2fd777ac4d78c3d3ea0c2442505b97a36f8c5c66f5/contract.json" with { type: "json" };
import type { Contract as Start } from "../../snapshots/fc06aa614ec9f1d7281ddb1c5b57c0b170faeba8bdde7064e4412dcacf05717b/contract";
import startContract from "../../snapshots/fc06aa614ec9f1d7281ddb1c5b57c0b170faeba8bdde7064e4412dcacf05717b/contract.json" with { type: "json" };
import { Migration, MigrationCLI, col } from "@prisma/orm-postgres/migration";

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: "public",
        table: "politica_visibilidade",
        column: col("responsavel_usuario_id", "uuid", {
          codecRef: { codecId: "pg/uuid@1" },
        }),
      }),
      this.dropNotNull({
        schema: "public",
        table: "politica_visibilidade",
        column: "responsavel_id",
      }),
      this.addForeignKey({
        schema: "public",
        table: "politica_visibilidade",
        foreignKey: {
          name: "politica_visibilidade_responsavel_usuario_id_fkey",
          columns: ["responsavel_usuario_id"],
          references: { schema: "public", table: "usuario", columns: ["id"] },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
