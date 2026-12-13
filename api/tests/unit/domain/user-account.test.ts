import assert from "node:assert/strict";
import test from "node:test";
import {
  UserAccount,
  type UserAccountRecord,
} from "../../../../api/backend/domain/identity/user-account";
import { DomainError } from "../../../../api/backend/domain/shared/domain-error";

const record: UserAccountRecord = {
  id: "usuario-1",
  name: "Ana Silva",
  email: "ANA@EXEMPLO.COM",
  cpf: "00000000000",
  role: "GESTOR",
  territory: "Centro",
  municipality: "Prefeitura A",
  mfa: false,
  status: "Ativo",
  lastAccess: "2026-12-01",
};

test("conta normaliza e-mail e suporta mudança de estado e nome", () => {
  const account = UserAccount.rehydrate(record);
  account.rename("  Ana Maria Silva ");
  account.changeEmail(" Nova@Exemplo.com ");
  account.deactivate();
  assert.equal(account.name, "Ana Maria Silva");
  assert.equal(account.email, "nova@exemplo.com");
  assert.equal(account.status, "Inativo");
  account.activate();
  assert.equal(account.status, "Ativo");
  assert.equal(account.equals(UserAccount.rehydrate(record)), true);
});

test("conta rejeita nome vazio e e-mail inválido", () => {
  assert.throws(
    () => UserAccount.rehydrate({ ...record, name: " " }),
    DomainError,
  );
  assert.throws(
    () => UserAccount.rehydrate({ ...record, email: "inválido" }),
    DomainError,
  );
  assert.throws(
    () => UserAccount.rehydrate(record).changeEmail("x"),
    DomainError,
  );
});
