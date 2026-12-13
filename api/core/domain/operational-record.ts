/** Registro transportável de um fluxo operacional com identificador estável. */
export type OperationalRecord = Record<string, unknown> & { id: string };
