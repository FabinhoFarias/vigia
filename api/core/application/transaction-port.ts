/** Porta central de transação para casos de uso que gravam em múltiplos módulos. */
export interface TransactionPort {
  execute<T>(operation: () => T | Promise<T>): Promise<T>;
  executeForTenant<T>(
    municipalityId: string,
    operation: () => T | Promise<T>,
  ): Promise<T>;
}
