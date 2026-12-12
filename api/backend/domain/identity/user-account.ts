import { AggregateRoot } from "../shared/entity";
import { DomainError } from "../shared/domain-error";

export type UserRole =
  | "ADMIN"
  | "GESTOR"
  | "EPIDEMIOLOGISTA"
  | "AGENTE_CAMPO"
  | "LABORATORISTA"
  | "DIGITADOR"
  | "PROFISSIONAL_APS";

export type OperationalFunction =
  | "CAMPO"
  | "DIGITACAO"
  | "LABORATORIO"
  | "LARVICIDA"
  | "PONTO_ESTRATEGICO";

export interface UserAccountRecord {
  id: string;
  name: string;
  email: string;
  cpf: string;
  role: UserRole;
  territory: string;
  municipality: string;
  mfa: boolean;
  status: "Ativo" | "Inativo";
  lastAccess: string;
  lastSync?: string;
  avatarUrl?: string;
  operationalFunctions?: OperationalFunction[];
}

/** Conta global de usuário; papéis municipais são concedidos separadamente. */
export class UserAccount extends AggregateRoot<string> {
  name: string;
  email: string;
  status: "Ativo" | "Inativo";

  private constructor(record: UserAccountRecord) {
    super(record.id);
    if (!record.name.trim())
      throw new DomainError(
        "O nome do usuário é obrigatório.",
        "USER_NAME_REQUIRED",
      );
    if (!/^\S+@\S+\.\S+$/.test(record.email))
      throw new DomainError(
        "O e-mail do usuário não é válido.",
        "USER_EMAIL_INVALID",
      );
    this.name = record.name.trim();
    this.email = record.email.trim().toLocaleLowerCase("pt-BR");
    this.status = record.status;
  }

  static rehydrate(record: UserAccountRecord): UserAccount {
    return new UserAccount(record);
  }

  rename(name: string): void {
    const normalized = name.trim();
    if (!normalized)
      throw new DomainError(
        "O nome do usuário é obrigatório.",
        "USER_NAME_REQUIRED",
      );
    this.name = normalized;
  }

  changeEmail(email: string): void {
    const normalized = email.trim().toLocaleLowerCase("pt-BR");
    if (!/^\S+@\S+\.\S+$/.test(normalized))
      throw new DomainError(
        "O e-mail do usuário não é válido.",
        "USER_EMAIL_INVALID",
      );
    this.email = normalized;
  }

  activate(): void {
    this.status = "Ativo";
  }

  deactivate(): void {
    this.status = "Inativo";
  }
}
