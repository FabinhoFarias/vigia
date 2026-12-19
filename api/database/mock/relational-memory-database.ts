import type { TransactionPort } from "../../core/application/transaction-port";
import {
  relationalEntityNames,
  relationalForeignKeys,
  relationalUniqueKeys,
  type RelationalEntityName,
} from "./relational-model";

export type RelationalRow = Record<string, unknown> & {
  id: string;
  prefeitura_id: string;
};
export type RelationalSeed = Partial<
  Record<RelationalEntityName, RelationalRow[]>
>;
export type RelationalFilters = Record<string, unknown>;
export type IdempotentInsertResult<T> = {
  outcome: "created" | "replayed" | "conflict";
  record: T;
};

export class PersistenceConstraintError extends Error {
  constructor(
    message: string,
    readonly code:
      | "PERSISTENCE_TENANT_REQUIRED"
      | "PERSISTENCE_TENANT_MISMATCH"
      | "PERSISTENCE_FK_CONFLICT"
      | "PERSISTENCE_UNIQUE_CONFLICT"
      | "PERSISTENCE_NOT_FOUND"
      | "PERSISTENCE_DELETE_RESTRICTED",
    readonly statusCode: 404 | 409,
  ) {
    super(message);
    this.name = "PersistenceConstraintError";
  }
}

function emptyCollections(): Record<
  RelationalEntityName,
  Map<string, RelationalRow>
> {
  return Object.fromEntries(
    relationalEntityNames.map((name) => [
      name,
      new Map<string, RelationalRow>(),
    ]),
  ) as Record<RelationalEntityName, Map<string, RelationalRow>>;
}
type RelationalTables = ReturnType<typeof emptyCollections>;
const propertyProjectionTables = new Set<RelationalEntityName>([
  "imovel",
  "bairro",
  "quarteirao",
  "versao_cadastro_imovel",
  "versao_unidade_territorial",
  "associacao_imovel_territorio",
  "planejamento",
  "item_planejamento",
  "vinculo_usuario",
  "atribuicao",
  "unidade_organizacional",
]);

/** Banco relacional volátil com cópia defensiva, escopo municipal e constraints. */
export class RelationalMemoryDatabase implements TransactionPort {
  private tables = emptyCollections();
  private transactionQueue: Promise<void> = Promise.resolve();
  private currentRevision = 0;
  private currentPropertyProjectionRevision = 0;
  private sharedTables = new Set<RelationalEntityName>();
  private transactionContext?: {
    originalTables: RelationalTables;
    originalRevision: number;
    originalPropertyProjectionRevision: number;
    originalSharedTables: Set<RelationalEntityName>;
    dirtyTables: Set<RelationalEntityName>;
  };

  /** Revisão para invalidar projeções derivadas após uma gravação. */
  get revision() {
    return this.currentRevision;
  }

  /** Revisiona apenas tabelas que alimentam a projeção de imóveis. */
  get propertyProjectionRevision() {
    return this.currentPropertyProjectionRevision;
  }

  /** Exporta cópias para seed/conformidade; nunca expõe as tabelas mutáveis. */
  exportSeed(): RelationalSeed {
    return Object.fromEntries(
      relationalEntityNames.map((table) => [
        table,
        [...this.tables[table].values()].map((row) => structuredClone(row)),
      ]),
    ) as RelationalSeed;
  }

  constructor(seed: RelationalSeed = {}) {
    this.loadSeed(seed);
    this.validateAll();
  }

  /** Forka um template validado; tabelas e linhas são compartilhadas até a primeira escrita. */
  fork(): RelationalMemoryDatabase {
    const forked = new RelationalMemoryDatabase();
    const tables = emptyCollections();
    for (const table of relationalEntityNames)
      tables[table] = this.tables[table];
    forked.tables = tables;
    forked.sharedTables = new Set(relationalEntityNames);
    forked.currentRevision = this.currentRevision;
    forked.currentPropertyProjectionRevision =
      this.currentPropertyProjectionRevision;
    return forked;
  }

  private ensureWritable(table: RelationalEntityName) {
    const wasShared = this.sharedTables.delete(table);
    const transaction = this.transactionContext;
    if (wasShared || (transaction && !transaction.dirtyTables.has(table))) {
      this.tables = {
        ...this.tables,
        [table]: new Map(this.tables[table]),
      } as typeof this.tables;
    }
    transaction?.dirtyTables.add(table);
  }

  private loadSeed(seed: RelationalSeed) {
    for (const table of relationalEntityNames)
      for (const input of seed[table] ?? []) {
        this.requireTenant(input.prefeitura_id);
        if (!input.id || typeof input.id !== "string")
          throw new PersistenceConstraintError(
            `A tabela ${table} exige uma chave id textual.`,
            "PERSISTENCE_UNIQUE_CONFLICT",
            409,
          );
        if (this.tables[table].has(input.id))
          throw this.uniqueError(table, "id");
        this.tables[table].set(input.id, structuredClone(input));
      }
  }

  private requireTenant(prefeituraId: string) {
    if (typeof prefeituraId !== "string" || prefeituraId.trim() === "")
      throw new PersistenceConstraintError(
        "Toda operação de persistência exige o identificador da prefeitura.",
        "PERSISTENCE_TENANT_REQUIRED",
        409,
      );
  }

  private scopedRow(
    table: RelationalEntityName,
    id: string,
    prefeituraId: string,
  ) {
    this.requireTenant(prefeituraId);
    const row = this.tables[table].get(id);
    return row?.prefeitura_id === prefeituraId ? row : undefined;
  }

  findById<T extends RelationalRow = RelationalRow>(
    table: RelationalEntityName,
    id: string,
    prefeituraId: string,
  ): T | null {
    const row = this.scopedRow(table, id, prefeituraId);
    return row ? (structuredClone(row) as T) : null;
  }

  findMany<T extends RelationalRow = RelationalRow>(
    table: RelationalEntityName,
    prefeituraId: string,
    filters: RelationalFilters = {},
  ): T[] {
    this.requireTenant(prefeituraId);
    return [...this.tables[table].values()]
      .filter(
        (row) =>
          row.prefeitura_id === prefeituraId &&
          Object.entries(filters).every(([field, value]) =>
            Array.isArray(value)
              ? value.includes(row[field])
              : row[field] === value,
          ),
      )
      .map((row) => structuredClone(row) as T);
  }

  /** Lê colunas explícitas para projeções, sem clonar payloads não consumidos. */
  findManySelected<T extends RelationalRow = RelationalRow>(
    table: RelationalEntityName,
    prefeituraId: string,
    fields: readonly string[],
    filters: RelationalFilters = {},
  ): T[] {
    this.requireTenant(prefeituraId);
    const selected: T[] = [];
    for (const row of this.tables[table].values()) {
      if (
        row.prefeitura_id !== prefeituraId ||
        !Object.entries(filters).every(([field, value]) =>
          Array.isArray(value)
            ? value.includes(row[field])
            : row[field] === value,
        )
      )
        continue;
      const projection: RelationalRow = {
        id: row.id,
        prefeitura_id: row.prefeitura_id,
      };
      for (const field of fields) projection[field] = row[field];
      selected.push(structuredClone(projection) as T);
    }
    return selected;
  }

  insert<T extends RelationalRow>(
    table: RelationalEntityName,
    prefeituraId: string,
    input: T,
  ): T {
    this.requireTenant(prefeituraId);
    if (input.prefeitura_id !== prefeituraId)
      throw new PersistenceConstraintError(
        "O registro não pertence à prefeitura da operação.",
        "PERSISTENCE_TENANT_MISMATCH",
        409,
      );
    const candidate = structuredClone(input);
    if (this.tables[table].has(candidate.id))
      throw this.uniqueError(table, "id");
    this.validateRow(table, candidate);
    this.ensureWritable(table);
    this.tables[table].set(candidate.id, candidate);
    this.currentRevision += 1;
    if (propertyProjectionTables.has(table))
      this.currentPropertyProjectionRevision += 1;
    return structuredClone(candidate);
  }

  /**
   * Persiste uma operação identificada pelo UUID do cliente. Reenvio idêntico
   * do mesmo autor devolve a linha existente; conteúdo ou autor divergente
   * retorna conflito sem sobrescrever a operação original.
   */
  insertIdempotent<T extends RelationalRow>(
    table: RelationalEntityName,
    prefeituraId: string,
    operationUuid: string,
    actorId: string,
    input: T,
    actorField = "autor_id",
  ): IdempotentInsertResult<T> {
    this.requireTenant(prefeituraId);
    if (!operationUuid.trim())
      throw new PersistenceConstraintError(
        "A operação exige um UUID de idempotência.",
        "PERSISTENCE_TENANT_REQUIRED",
        409,
      );
    const existing = [...this.tables[table].values()].find(
      (row) =>
        row.prefeitura_id === prefeituraId &&
        row.operation_uuid === operationUuid,
    );
    if (existing) {
      const sameActor = existing[actorField] === actorId;
      const samePayload = Object.entries(input).every(
        ([field, value]) =>
          JSON.stringify(existing[field]) === JSON.stringify(value),
      );
      return {
        outcome: sameActor && samePayload ? "replayed" : "conflict",
        record: structuredClone(existing) as T,
      };
    }
    const candidate = structuredClone({
      ...input,
      prefeitura_id: prefeituraId,
      operation_uuid: operationUuid,
      [actorField]: actorId,
    }) as T;
    const created = this.insert(table, prefeituraId, candidate);
    return { outcome: "created", record: created };
  }

  update<T extends RelationalRow>(
    table: RelationalEntityName,
    id: string,
    prefeituraId: string,
    changes: Partial<T>,
  ): T {
    const existing = this.scopedRow(table, id, prefeituraId);
    if (!existing)
      throw new PersistenceConstraintError(
        "O registro não foi encontrado para a prefeitura informada.",
        "PERSISTENCE_NOT_FOUND",
        404,
      );
    if (
      (changes.id !== undefined && changes.id !== id) ||
      (changes.prefeitura_id !== undefined &&
        changes.prefeitura_id !== prefeituraId)
    )
      throw new PersistenceConstraintError(
        "A chave e a prefeitura do registro são imutáveis.",
        "PERSISTENCE_TENANT_MISMATCH",
        409,
      );
    const candidate = {
      ...structuredClone(existing),
      ...structuredClone(changes),
      id,
      prefeitura_id: prefeituraId,
    } as T;
    this.validateRow(table, candidate, id);
    this.ensureWritable(table);
    this.tables[table].set(id, candidate);
    this.currentRevision += 1;
    if (propertyProjectionTables.has(table))
      this.currentPropertyProjectionRevision += 1;
    return structuredClone(candidate);
  }

  delete(
    table: RelationalEntityName,
    id: string,
    prefeituraId: string,
  ): boolean {
    const existing = this.scopedRow(table, id, prefeituraId);
    if (!existing) return false;
    const reference = relationalForeignKeys.find(
      (foreignKey) =>
        foreignKey.target === table &&
        [...this.tables[foreignKey.table].values()].some(
          (row) =>
            row.prefeitura_id === prefeituraId && row[foreignKey.field] === id,
        ),
    );
    if (reference)
      throw new PersistenceConstraintError(
        `O registro ainda é referenciado por ${reference.table}.${reference.field}.`,
        "PERSISTENCE_DELETE_RESTRICTED",
        409,
      );
    this.ensureWritable(table);
    const deleted = this.tables[table].delete(id);
    if (deleted) {
      this.currentRevision += 1;
      if (propertyProjectionTables.has(table))
        this.currentPropertyProjectionRevision += 1;
    }
    return deleted;
  }

  async execute<T>(operation: () => T | Promise<T>): Promise<T> {
    let release!: () => void;
    const previous = this.transactionQueue;
    this.transactionQueue = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    const previousContext = this.transactionContext;
    const ownsTransaction = !previousContext;
    if (ownsTransaction)
      this.transactionContext = {
        originalTables: this.tables,
        originalRevision: this.currentRevision,
        originalPropertyProjectionRevision:
          this.currentPropertyProjectionRevision,
        originalSharedTables: new Set(this.sharedTables),
        dirtyTables: new Set(),
      };
    try {
      return await operation();
    } catch (error) {
      if (ownsTransaction && this.transactionContext) {
        this.tables = this.transactionContext.originalTables;
        this.currentRevision = this.transactionContext.originalRevision;
        this.currentPropertyProjectionRevision =
          this.transactionContext.originalPropertyProjectionRevision;
        this.sharedTables = this.transactionContext.originalSharedTables;
      }
      throw error;
    } finally {
      if (ownsTransaction) this.transactionContext = previousContext;
      release();
    }
  }

  executeForTenant<T>(
    municipalityId: string,
    operation: () => T | Promise<T>,
  ): Promise<T> {
    if (!municipalityId.trim())
      return Promise.reject(
        new PersistenceConstraintError(
          "Prefeitura obrigatória para abrir uma transação.",
          "PERSISTENCE_TENANT_REQUIRED",
          409,
        ),
      );
    return this.execute(operation);
  }

  /** Transação síncrona com snapshot por tabela na primeira escrita. */
  executeSync<T>(operation: () => T): T {
    if (this.transactionContext) return operation();
    const previousContext = this.transactionContext;
    this.transactionContext = {
      originalTables: this.tables,
      originalRevision: this.currentRevision,
      originalPropertyProjectionRevision:
        this.currentPropertyProjectionRevision,
      originalSharedTables: new Set(this.sharedTables),
      dirtyTables: new Set(),
    };
    try {
      const result = operation();
      if (result && typeof (result as { then?: unknown }).then === "function")
        throw new TypeError("executeSync não aceita operações assíncronas.");
      return result;
    } catch (error) {
      this.tables = this.transactionContext.originalTables;
      this.currentRevision = this.transactionContext.originalRevision;
      this.currentPropertyProjectionRevision =
        this.transactionContext.originalPropertyProjectionRevision;
      this.sharedTables = this.transactionContext.originalSharedTables;
      throw error;
    } finally {
      this.transactionContext = previousContext;
    }
  }

  private validateAll() {
    const uniqueValues = new Map<string, Set<string>>();
    for (const table of relationalEntityNames) {
      for (const row of this.tables[table].values()) {
        this.requireTenant(row.prefeitura_id);
        for (const foreignKey of relationalForeignKeys) {
          if (foreignKey.table !== table) continue;
          const targetId = row[foreignKey.field];
          if (targetId === null || targetId === undefined || targetId === "") {
            if (foreignKey.optional) continue;
            throw new PersistenceConstraintError(
              `A referência ${table}.${foreignKey.field} é obrigatória.`,
              "PERSISTENCE_FK_CONFLICT",
              409,
            );
          }
          const target = this.tables[foreignKey.target].get(String(targetId));
          if (!target || target.prefeitura_id !== row.prefeitura_id)
            throw new PersistenceConstraintError(
              `A referência ${table}.${foreignKey.field} não existe na mesma prefeitura.`,
              "PERSISTENCE_FK_CONFLICT",
              409,
            );
        }
        for (const fields of relationalUniqueKeys[table] ?? []) {
          const values = fields.map((field) => row[field]);
          if (
            values.some(
              (value) => value === null || value === undefined || value === "",
            )
          )
            continue;
          const indexName = `${table}:${fields.join("+")}`;
          const key = JSON.stringify([row.prefeitura_id, ...values]);
          const seen = uniqueValues.get(indexName) ?? new Set<string>();
          if (seen.has(key)) throw this.uniqueError(table, fields.join("+"));
          seen.add(key);
          uniqueValues.set(indexName, seen);
        }
      }
    }
  }

  private validateRow(
    table: RelationalEntityName,
    row: RelationalRow,
    ignoreId?: string,
  ) {
    this.requireTenant(row.prefeitura_id);
    for (const foreignKey of relationalForeignKeys) {
      if (foreignKey.table !== table) continue;
      const targetId = row[foreignKey.field];
      if (targetId === null || targetId === undefined || targetId === "") {
        if (foreignKey.optional) continue;
        throw new PersistenceConstraintError(
          `A referência ${table}.${foreignKey.field} é obrigatória.`,
          "PERSISTENCE_FK_CONFLICT",
          409,
        );
      }
      const target = this.tables[foreignKey.target].get(String(targetId));
      if (!target || target.prefeitura_id !== row.prefeitura_id)
        throw new PersistenceConstraintError(
          `A referência ${table}.${foreignKey.field} não existe na mesma prefeitura.`,
          "PERSISTENCE_FK_CONFLICT",
          409,
        );
    }
    for (const fields of relationalUniqueKeys[table] ?? []) {
      const values = fields.map((field) => row[field]);
      if (
        values.some(
          (value) => value === null || value === undefined || value === "",
        )
      )
        continue;
      const duplicate = [...this.tables[table].values()].find(
        (other) =>
          other.id !== ignoreId &&
          other.prefeitura_id === row.prefeitura_id &&
          fields.every((field, index) => other[field] === values[index]),
      );
      if (duplicate) throw this.uniqueError(table, fields.join("+"));
    }
  }

  private uniqueError(table: RelationalEntityName, key: string) {
    return new PersistenceConstraintError(
      `Já existe um registro em ${table} com a chave única ${key}.`,
      "PERSISTENCE_UNIQUE_CONFLICT",
      409,
    );
  }
}
