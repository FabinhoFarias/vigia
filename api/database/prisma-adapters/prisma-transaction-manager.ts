import type { TransactionPort } from "../../modules/gestao/application/transaction-port";
import {
  withPrismaTenant,
  withPrismaTransaction,
} from "../prisma/prisma-client";

/** Adapter transacional; com prefeitura definida, também configura a política RLS. */
export class PrismaTransactionManager implements TransactionPort {
  execute<T>(operation: () => T | Promise<T>): Promise<T> {
    return withPrismaTransaction(async () => operation());
  }

  executeForTenant<T>(
    municipalityId: string,
    operation: () => T | Promise<T>,
  ): Promise<T> {
    return withPrismaTenant(municipalityId, async () => operation());
  }
}
