#!/usr/bin/env -S node
import type { Contract as End } from "../../snapshots/0599e01ceae70d7ea802819a773cfd813a867341e6bdf8c74b5e5559cdb89fd4/contract";
import endContract from "../../snapshots/0599e01ceae70d7ea802819a773cfd813a867341e6bdf8c74b5e5559cdb89fd4/contract.json" with { type: "json" };
import type { Contract as Start } from "../../snapshots/24f96ddd226711d11b2f4ceb8cb6dd8aeb68e3a0561da75786cd48ec9ee66a4d/contract";
import startContract from "../../snapshots/24f96ddd226711d11b2f4ceb8cb6dd8aeb68e3a0561da75786cd48ec9ee66a4d/contract.json" with { type: "json" };
import { Migration, MigrationCLI } from "@prisma/orm-postgres/migration";

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropConstraint({
        schema: "public",
        table: "tenant_host_directory",
        constraint: "tenant_host_directory_plataforma_id_fkey",
        kind: "foreignKey",
      }),
      this.dropIndex({
        schema: "public",
        table: "tenant_host_directory",
        index: "tenant_host_directory_plataforma_id_idx",
      }),
      this.dropColumn({
        schema: "public",
        table: "tenant_host_directory",
        column: "plataforma_id",
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
