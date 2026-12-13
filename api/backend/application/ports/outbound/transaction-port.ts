/** Fronteira para executar uma operação composta de forma atômica. */
export interface TransactionPort {
  execute<T>(operation: () => T | Promise<T>): Promise<T>;
}
