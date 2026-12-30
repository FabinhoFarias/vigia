#!/usr/bin/env -S node
import type { Contract as End } from "../../snapshots/24f96ddd226711d11b2f4ceb8cb6dd8aeb68e3a0561da75786cd48ec9ee66a4d/contract";
import endContract from "../../snapshots/24f96ddd226711d11b2f4ceb8cb6dd8aeb68e3a0561da75786cd48ec9ee66a4d/contract.json" with { type: "json" };
import type { Contract as Start } from "../../snapshots/8bafd229399a2ecd9c38ac8a4cc7c20511f0db8f6cba0b299cf2588dfb2880c0/contract";
import startContract from "../../snapshots/8bafd229399a2ecd9c38ac8a4cc7c20511f0db8f6cba0b299cf2588dfb2880c0/contract.json" with { type: "json" };
import { Migration, MigrationCLI } from "@prisma/orm-postgres/migration";

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropColumn({
        schema: "public",
        table: "configuracao_institucional_prefeitura",
        column: "app_url",
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
