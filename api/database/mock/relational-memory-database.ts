import type { TransactionPort } from "../../core/application/transaction-port";
import {
  PersistenceError,
  type PersistenceErrorCode,
  type PersistenceErrorStatus,
} from "../../core/domain/persistence-error";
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

export class PersistenceConstraintError extends PersistenceError {
  constructor(
    message: string,
    code: PersistenceErrorCode,
    statusCode: PersistenceErrorStatus,
  ) {
    super(message, code, statusCode);
  }
}

export function requireMunicipalityScope(municipalityId: string): string {
  if (typeof municipalityId !== "string" || !municipalityId.trim())
    throw new PersistenceConstraintError(
      "Toda operação de persistência exige o identificador da prefeitura.",
      "PERSISTENCE_TENANT_REQUIRED",
      400,
    );
  return municipalityId;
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
function relationalKey(municipalityId: string, id: string) {
  return JSON.stringify([municipalityId, id]);
}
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
    tenantId?: string;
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
        if (typeof input.id !== "string" || !input.id.trim())
          throw new PersistenceConstraintError(
            `A tabela ${table} exige um identificador válido.`,
            "PERSISTENCE_CHECK_CONFLICT",
            400,
          );
        const key = relationalKey(input.prefeitura_id, input.id);
        if (this.tables[table].has(key)) throw this.uniqueError(table, "id");
        this.tables[table].set(key, structuredClone(input));
      }
  }

  private requireTenant(prefeituraId: string) {
    const tenantId = requireMunicipalityScope(prefeituraId);
    if (
      this.transactionContext?.tenantId &&
      this.transactionContext.tenantId !== tenantId
    )
      throw new PersistenceConstraintError(
        "A transação tentou acessar outra prefeitura.",
        "PERSISTENCE_TENANT_MISMATCH",
        409,
      );
  }

  private scopedRow(
    table: RelationalEntityName,
    id: string,
    prefeituraId: string,
  ) {
    this.requireTenant(prefeituraId);
    if (typeof id !== "string" || !id.trim())
      throw new PersistenceConstraintError(
        "Toda operação de persistência exige um identificador de recurso.",
        "PERSISTENCE_CHECK_CONFLICT",
        400,
      );
    const row = this.tables[table].get(relationalKey(prefeituraId, id));
    if (
      !row &&
      [...this.tables[table].values()].some((candidate) => candidate.id === id)
    )
      throw new PersistenceConstraintError(
        "A operação tentou acessar um registro fora do escopo da prefeitura.",
        "PERSISTENCE_TENANT_MISMATCH",
        409,
      );
    return row;
  }

  private validateForeignKey(
    row: RelationalRow,
    foreignKey: (typeof relationalForeignKeys)[number],
  ) {
    const targetId = row[foreignKey.field];
    if (targetId === null || targetId === undefined || targetId === "") {
      if (foreignKey.optional) return;
      throw new PersistenceConstraintError(
        "Uma referência obrigatória não foi informada.",
        "PERSISTENCE_FK_CONFLICT",
        409,
      );
    }
    const target = this.tables[foreignKey.target].get(
      relationalKey(row.prefeitura_id, String(targetId)),
    );
    if (!target)
      if (
        [...this.tables[foreignKey.target].values()].some(
          (candidate) => candidate.id === String(targetId),
        )
      )
        throw new PersistenceConstraintError(
          "Uma referência informada pertence a outra prefeitura.",
          "PERSISTENCE_TENANT_MISMATCH",
          409,
        );
    if (!target)
      throw new PersistenceConstraintError(
        "Uma referência informada não existe.",
        "PERSISTENCE_FK_CONFLICT",
        409,
      );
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
    if (typeof candidate.id !== "string" || !candidate.id.trim())
      throw new PersistenceConstraintError(
        "Toda gravação exige um identificador de recurso.",
        "PERSISTENCE_CHECK_CONFLICT",
        400,
      );
    const key = relationalKey(prefeituraId, candidate.id);
    if (this.tables[table].has(key)) throw this.uniqueError(table, "id");
    this.validateRow(table, candidate);
    this.ensureWritable(table);
    this.tables[table].set(key, candidate);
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
        "PERSISTENCE_CHECK_CONFLICT",
        400,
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
    this.tables[table].set(relationalKey(prefeituraId, id), candidate);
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
    if (!existing)
      throw new PersistenceConstraintError(
        "O registro não foi encontrado para a prefeitura informada.",
        "PERSISTENCE_NOT_FOUND",
        404,
      );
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
        "PERSISTENCE_CHECK_CONFLICT",
        409,
      );
    this.ensureWritable(table);
    const deleted = this.tables[table].delete(relationalKey(prefeituraId, id));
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
    try {
      requireMunicipalityScope(municipalityId);
    } catch (error) {
      return Promise.reject(error);
    }
    if (
      this.transactionContext?.tenantId &&
      this.transactionContext.tenantId !== municipalityId
    )
      return Promise.reject(
        new PersistenceConstraintError(
          "A transação tentou acessar outra prefeitura.",
          "PERSISTENCE_TENANT_MISMATCH",
          409,
        ),
      );
    return this.execute(async () => {
      const context = this.transactionContext;
      if (!context) throw new Error("Contexto transacional indisponível.");
      const previousTenant = context.tenantId;
      context.tenantId = municipalityId;
      try {
        return await operation();
      } finally {
        context.tenantId = previousTenant;
      }
    });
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
          this.validateForeignKey(row, foreignKey);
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
      this.validateForeignKey(row, foreignKey);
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
