import type { TransactionPort } from "../../../application/ports/outbound/transaction-port";
import {
  withPrismaTenant,
  withPrismaTransaction,
} from "../../../../database/prisma/prisma-client";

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
