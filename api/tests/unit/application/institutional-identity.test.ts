import assert from "node:assert/strict";
import { test } from "node:test";
import type {
  InstitutionalAccountRecord,
  InstitutionalAccountStorePort,
} from "../../../core/application/ports/institutional-identity-store";
import type { InstitutionalEmailMessage } from "../../../core/application/ports/institutional-email";
import { InstitutionalIdentityOperations } from "../../../core/application/use-cases/institutional-identity-operations";
import { BcryptPasswordHasher } from "../../../core/adapters/security/bcrypt-password-hasher";
import {
  computeInstitutionalEmailLookupHash,
  decryptInstitutionalEmail,
  encryptInstitutionalEmail,
} from "../../../core/adapters/security/field-cipher";
import type {
  IdentityPrincipal,
  IssuedIdentitySession,
} from "../../../core/domain/identity/session";
import type { Request, Response } from "express";
import { tenantRouteScope } from "../../../server/tenant-route-scope";
import { RelationalMemoryDatabase } from "../../../database/mock/relational-memory-database";
import { mockOrganizations } from "../../../database/mock/data/organization";
import { RelationalInstitutionalIdentityStore } from "../../../core/adapters/mock/relational-institutional-identity-store";
import { auditIdentityEvent } from "../../../core/adapters/http/request-audit";

(process.env as Record<string, string | undefined>).NODE_ENV = "test";

class TestStore implements InstitutionalAccountStorePort {
  readonly accounts = new Map<string, InstitutionalAccountRecord>();
  readonly outbox: Array<Record<string, unknown>> = [];
  readonly emailConfigs = new Map<
    string,
    NonNullable<
      Awaited<ReturnType<InstitutionalAccountStorePort["getEmailConfig"]>>
    >
  >();

  async resolveMunicipalityByHost(host: string) {
    const municipalityId =
      host === "tenant-a.test"
        ? "tenant-a"
        : host === "tenant-b.test"
          ? "tenant-b"
          : null;
    return municipalityId ? { municipalityId, platformId: "platform-1" } : null;
  }
  async listMunicipalityIds() {
    return ["tenant-a", "tenant-b"];
  }
  async getEmailConfig(municipalityId: string) {
    return this.emailConfigs.get(municipalityId) ?? null;
  }
  async saveEmailConfig(
    municipalityId: string,
    config: Parameters<InstitutionalAccountStorePort["saveEmailConfig"]>[1],
  ) {
    this.emailConfigs.set(municipalityId, { ...config });
  }
  async updateInstitutionalAppUrl(municipalityId: string, appUrl: string) {
    const config = this.emailConfigs.get(municipalityId);
    if (!config) return false;
    this.emailConfigs.set(municipalityId, { ...config, appUrl });
    return true;
  }
  async resolvePlatformId() {
    return "platform-1";
  }
  async isSessionCurrent(
    _municipalityId: string,
    userId: string,
    authVersion: number,
  ) {
    const account = this.accounts.get(userId);
    return Boolean(account && account.authVersion === authVersion);
  }
  async resolveUnit() {
    return "secretaria-a";
  }
  async createAccount(account: InstitutionalAccountRecord) {
    if (
      [...this.accounts.values()].some(
        (item) =>
          item.emailLookupHash === account.emailLookupHash &&
          item.municipalityId === account.municipalityId,
      )
    )
      throw new Error("INSTITUTIONAL_EMAIL_ALREADY_EXISTS");
    this.accounts.set(account.id, structuredClone(account));
  }
  async findByEmailHash(municipalityId: string, emailLookupHash: string) {
    return (
      [...this.accounts.values()].find(
        (item) =>
          item.municipalityId === municipalityId &&
          item.emailLookupHash === emailLookupHash,
      ) ?? null
    );
  }
  async findById(municipalityId: string, id: string) {
    const account = this.accounts.get(id);
    return account?.municipalityId === municipalityId ? account : null;
  }
  async listAccounts(municipalityId: string) {
    return [...this.accounts.values()].filter(
      (item) => item.municipalityId === municipalityId,
    );
  }
  async saveAccount(account: InstitutionalAccountRecord) {
    this.accounts.set(account.id, structuredClone(account));
  }
  async recordEmail(
    input: Parameters<InstitutionalAccountStorePort["recordEmail"]>[0],
  ) {
    this.outbox.push({ ...input });
    return String(this.outbox.length);
  }
  async updateEmail(
    id: string,
    _municipalityId: string,
    update: Parameters<InstitutionalAccountStorePort["updateEmail"]>[2],
  ) {
    this.outbox[Number(id) - 1] = { ...this.outbox[Number(id) - 1], ...update };
  }
}

const admin: IdentityPrincipal = {
  id: "admin-1",
  email: "admin@example.test",
  role: "ADMIN",
  municipalityId: "tenant-a",
  secretariaIds: [],
  unidadeIds: [],
  clientType: "WEB",
  scopes: [],
};

function makeOperations() {
  const store = new TestStore();
  const sent: InstitutionalEmailMessage[] = [];
  const email = {
    async send(message: InstitutionalEmailMessage) {
      sent.push(message);
      return { messageId: "brevo-test-message" };
    },
  };
  const identity = {
    async issueSession(
      principal: IdentityPrincipal,
    ): Promise<IssuedIdentitySession> {
      return {
        principal,
        accessToken: "test-token",
        tokenType: "Bearer",
        expiresIn: 1800,
      };
    },
  } as never;
  const operations = new InstitutionalIdentityOperations(
    store,
    new BcryptPasswordHasher(4),
    email,
    identity,
  );
  return { store, sent, operations };
}

test("e-mail institucional é cifrado e seu lookup é estável e isolado por prefeitura", () => {
  const address = "usuario@instituicao.test";
  const cipher = encryptInstitutionalEmail(address, "tenant-a");
  assert.notEqual(cipher, address);
  assert.equal(decryptInstitutionalEmail(cipher, "tenant-a"), address);
  assert.equal(
    computeInstitutionalEmailLookupHash(address, "tenant-a"),
    computeInstitutionalEmailLookupHash(address.toUpperCase(), "tenant-a"),
  );
  assert.notEqual(
    computeInstitutionalEmailLookupHash(address, "tenant-a"),
    computeInstitutionalEmailLookupHash(address, "tenant-b"),
  );
});

test("autoedição valida senha atual e persiste nome e nova senha no vínculo autenticado", async () => {
  const { operations, store, sent } = makeOperations();
  const created = await operations.createUser(admin, {
    municipalityId: "tenant-a",
    name: "Pessoa de Teste",
    email: "perfil@tenant.test",
    role: "GESTOR",
    unitId: "unidade-a",
  });
  const temporaryPassword = sent[0]!.html.match(
    /Senha temporária: <strong>([^<]+)<\/strong>/,
  )?.[1];
  assert.ok(temporaryPassword);
  const initial = await operations.authenticate({
    municipalityId: "tenant-a",
    email: "perfil@tenant.test",
    password: temporaryPassword,
    clientType: "WEB",
  });
  assert.ok(initial);
  assert.equal(
    await operations.changeFirstAccessPassword({
      principal: initial,
      currentPassword: temporaryPassword,
      newPassword: "SenhaInicialForte-2027",
    }),
    true,
  );
  const principal = await operations.authenticate({
    municipalityId: "tenant-a",
    email: "perfil@tenant.test",
    password: "SenhaInicialForte-2027",
    clientType: "WEB",
  });
  assert.ok(principal);

  await assert.rejects(
    operations.updateOwnProfile(principal, {
      name: "Pessoa Atualizada",
      currentPassword: "SenhaErrada-2027",
      newPassword: "SenhaNovaForte-2027",
    }),
    /INSTITUTIONAL_PROFILE_CURRENT_PASSWORD_INVALID/,
  );
  const updated = await operations.updateOwnProfile(principal, {
    name: "Pessoa Atualizada",
    currentPassword: "SenhaInicialForte-2027",
    newPassword: "SenhaNovaForte-2027",
    avatarReference: "https://images.example.test/perfil/usuario.png",
  });
  const account = await store.findById("tenant-a", created.id);
  assert.equal(updated.name, "Pessoa Atualizada");
  assert.equal(
    updated.avatarReference,
    "https://images.example.test/perfil/usuario.png",
  );
  assert.ok(account);
  assert.equal(account.name, "Pessoa Atualizada");
  assert.equal(
    account.avatarReference,
    "https://images.example.test/perfil/usuario.png",
  );
  assert.equal(
    (await operations.getOwnProfile(principal)).avatarReference,
    "https://images.example.test/perfil/usuario.png",
  );
  assert.equal(account.authVersion, principal.authVersion! + 1);
  assert.equal(
    await new BcryptPasswordHasher(4).verify(
      "SenhaNovaForte-2027",
      account.passwordHash,
    ),
    true,
  );
});

test("referência de avatar rejeita HTTP e URLs com credenciais", async () => {
  const { operations, store, sent } = makeOperations();
  const created = await operations.createUser(admin, {
    municipalityId: "tenant-a",
    name: "Pessoa de Teste",
    email: "perfil-avatar@tenant.test",
    role: "GESTOR",
    unitId: "unidade-a",
  });
  const temporaryPassword = sent[0]!.html.match(
    /Senha temporária: <strong>([^<]+)<\/strong>/,
  )?.[1];
  assert.ok(temporaryPassword);
  const principal = await operations.authenticate({
    municipalityId: "tenant-a",
    email: "perfil-avatar@tenant.test",
    password: temporaryPassword,
    clientType: "WEB",
  });
  assert.ok(principal);
  await operations.changeFirstAccessPassword({
    principal,
    currentPassword: temporaryPassword,
    newPassword: "SenhaInicialForte-2027",
  });
  const authenticated = await operations.authenticate({
    municipalityId: "tenant-a",
    email: "perfil-avatar@tenant.test",
    password: "SenhaInicialForte-2027",
    clientType: "WEB",
  });
  assert.ok(authenticated);

  await assert.rejects(
    operations.updateOwnProfile(authenticated, {
      name: "Pessoa de Teste",
      avatarReference: "http://images.example.test/avatar.png",
    }),
    { message: "INSTITUTIONAL_AVATAR_REFERENCE_INVALID" },
  );
  await assert.rejects(
    operations.updateOwnProfile(authenticated, {
      name: "Pessoa de Teste",
      avatarReference: "https://user:pass@images.example.test/avatar.png",
    }),
    { message: "INSTITUTIONAL_AVATAR_REFERENCE_INVALID" },
  );
  assert.equal(
    (await store.findById("tenant-a", created.id))?.avatarReference ?? null,
    null,
  );
});

test("cadastro envia senha temporária, persiste somente hash e exige troca no primeiro acesso", async () => {
  const { operations, store, sent } = makeOperations();
  const created = await operations.createUser(admin, {
    municipalityId: "tenant-a",
    name: "Pessoa de Teste",
    email: "pessoa@tenant.test",
    role: "AGENTE_CAMPO",
    unitId: "unidade-a",
  });
  assert.equal(created.emailStatus, "ENVIADO");
  assert.equal(sent.length, 1);
  const account = await store.findById("tenant-a", created.id);
  assert.ok(account);
  assert.equal(account.mustChangePassword, true);
  assert.equal(account.emailEncrypted.includes("pessoa@tenant.test"), false);
  assert.equal(
    JSON.stringify(store.outbox).includes("pessoa@tenant.test"),
    false,
  );
  const temporaryPassword = sent[0]!.html.match(
    /Senha temporária: <strong>([^<]+)<\/strong>/,
  )?.[1];
  assert.ok(temporaryPassword);
  const authenticated = await operations.authenticate({
    municipalityId: "tenant-a",
    email: "pessoa@tenant.test",
    password: temporaryPassword,
    clientType: "WEB",
  });
  assert.equal(authenticated?.mustChangePassword, true);
  assert.ok(authenticated);
  assert.equal(await operations.isSessionCurrent(authenticated), true);
  assert.equal(
    await operations.changeFirstAccessPassword({
      principal: authenticated!,
      currentPassword: temporaryPassword,
      newPassword: "NovaSenhaSegura-2026",
    }),
    true,
  );
  assert.equal(
    (await store.findById("tenant-a", created.id))?.mustChangePassword,
    false,
  );
  assert.equal(await operations.isSessionCurrent(authenticated), false);
  assert.equal(
    await operations.authenticate({
      municipalityId: "tenant-a",
      email: "pessoa@tenant.test",
      password: temporaryPassword,
      clientType: "WEB",
    }),
    null,
  );
});

test("cadastro persiste CPF cifrado e funções operacionais sem ativar MFA", async () => {
  const { operations, store } = makeOperations();
  const created = await operations.createUser(admin, {
    municipalityId: "tenant-a",
    name: "Usuário Operacional",
    email: "operacional@tenant.test",
    role: "AGENTE_CAMPO",
    unitId: "unidade-a",
    cpf: "529.982.247-25",
    operationalFunctions: ["CAMPO", "LARVICIDA", "CAMPO"],
  });
  const account = await store.findById("tenant-a", created.id);
  assert.ok(account);
  assert.equal(account.cpfEncrypted?.includes("52998224725"), false);
  assert.equal(account.cpfLookupHash?.length, 64);
  assert.equal(account.mfaEnabled, false);
  assert.deepEqual(account.operationalFunctions, ["CAMPO", "LARVICIDA"]);
  assert.equal(
    (await operations.listUsers("tenant-a")).find(
      (user) => user.id === created.id,
    )?.cpf,
    "52998224725",
  );
});

test("edição e ativação/desativação persistem no vínculo do município do ator", async () => {
  const { operations, store } = makeOperations();
  const created = await operations.createUser(admin, {
    municipalityId: "tenant-a",
    name: "Usuário Editável",
    email: "editavel@tenant.test",
    role: "AGENTE_CAMPO",
    unitId: "unidade-a",
  });
  const updated = await operations.updateUser(admin, created.id, {
    name: "Usuário Atualizado",
    email: "atualizado@tenant.test",
    role: "GESTOR",
    unitId: "unidade-b",
    operationalFunctions: ["DIGITACAO"],
  });
  assert.equal(updated.name, "Usuário Atualizado");
  assert.deepEqual(updated.operationalFunctions, ["DIGITACAO"]);
  assert.equal(
    (await store.findById("tenant-a", created.id))?.unitId,
    "unidade-b",
  );
  assert.deepEqual(
    await operations.setUserStatus(admin, created.id, "INATIVO"),
    {
      id: created.id,
      active: false,
    },
  );
  assert.equal((await store.findById("tenant-a", created.id))?.active, false);
  await assert.rejects(
    operations.updateUser(
      { ...admin, municipalityId: "tenant-b" },
      created.id,
      {
        name: "Outro Município",
        email: "outro@tenant.test",
        role: "GESTOR",
        unitId: "unidade-b",
      },
    ),
    { message: "INSTITUTIONAL_ACCOUNT_NOT_FOUND" },
  );
});

test("exigência de MFA é rejeitada enquanto a política não existe no schema", async () => {
  const { operations, store } = makeOperations();
  await assert.rejects(
    operations.createUser(admin, {
      municipalityId: "tenant-a",
      name: "Usuário MFA",
      email: "mfa@tenant.test",
      role: "GESTOR",
      unitId: "unidade-a",
      mfaRequired: true,
    }),
    { message: "INSTITUTIONAL_MFA_POLICY_UNSUPPORTED" },
  );
  assert.equal((await store.listAccounts("tenant-a")).length, 0);
});

test("reemitir credencial invalida sessões anteriores e senha temporária expirada", async () => {
  const { operations, store, sent } = makeOperations();
  const created = await operations.createUser(admin, {
    municipalityId: "tenant-a",
    name: "Pessoa",
    email: "pessoa@tenant.test",
    role: "GESTOR",
    unitId: "unidade-a",
  });
  const originalPassword = sent[0]?.html.match(
    /Senha temporária: <strong>([^<]+)<\/strong>/,
  )?.[1];
  assert.ok(originalPassword);
  const oldSession = await operations.authenticate({
    municipalityId: "tenant-a",
    email: "pessoa@tenant.test",
    password: originalPassword,
    clientType: "WEB",
  });
  assert.ok(oldSession);

  assert.equal(
    await operations.reissueTemporaryPassword(admin, created.id),
    "ENVIADO",
  );
  assert.equal(await operations.isSessionCurrent(oldSession), false);
  assert.equal(
    await operations.changeFirstAccessPassword({
      principal: oldSession,
      currentPassword: originalPassword,
      newPassword: "SenhaNovaSegura-2026",
    }),
    false,
  );
  const account = await store.findById("tenant-a", created.id);
  assert.ok(account?.tempPasswordExpiresAt);
  account.tempPasswordExpiresAt = new Date(Date.now() - 1);
  await store.saveAccount(account);
  assert.equal(
    await operations.changeFirstAccessPassword({
      principal: { ...oldSession, authVersion: account.authVersion },
      currentPassword: originalPassword,
      newPassword: "SenhaNovaSegura-2026",
    }),
    false,
  );
});

test("logout institucional incrementa auth_version e invalida a sessão em qualquer instância", async () => {
  const { operations, store, sent } = makeOperations();
  const created = await operations.createUser(admin, {
    municipalityId: "tenant-a",
    name: "Pessoa",
    email: "pessoa@tenant.test",
    role: "GESTOR",
    unitId: "unidade-a",
  });
  const temporaryPassword = sent[0]?.html.match(
    /Senha temporária: <strong>([^<]+)<\/strong>/,
  )?.[1];
  assert.ok(temporaryPassword);
  const session = await operations.authenticate({
    municipalityId: "tenant-a",
    email: "pessoa@tenant.test",
    password: temporaryPassword,
    clientType: "WEB",
  });
  assert.ok(session);
  assert.equal(await operations.isSessionCurrent(session), true);
  assert.equal(await operations.revokeSession(session), true);
  assert.equal(await operations.isSessionCurrent(session), false);
  assert.equal((await store.findById("tenant-a", created.id))?.authVersion, 2);
});

test("cinco falhas de senha bloqueiam temporariamente a conta", async () => {
  const { operations, store, sent } = makeOperations();
  const created = await operations.createUser(admin, {
    municipalityId: "tenant-a",
    name: "Pessoa",
    email: "pessoa@tenant.test",
    role: "GESTOR",
    unitId: "unidade-a",
  });
  const messageHtml = sent[0]?.html;
  assert.ok(messageHtml);
  const temporaryPassword = messageHtml.match(
    /Senha temporária: <strong>([^<]+)<\/strong>/,
  )?.[1];
  assert.ok(temporaryPassword);
  await operations.changeFirstAccessPassword({
    principal: (await operations.authenticate({
      municipalityId: "tenant-a",
      email: "pessoa@tenant.test",
      password: temporaryPassword,
      clientType: "WEB",
    }))!,
    currentPassword: temporaryPassword,
    newPassword: "NovaSenhaSegura-2026",
  });
  for (let attempt = 0; attempt < 5; attempt++)
    await operations.authenticate({
      municipalityId: "tenant-a",
      email: "pessoa@tenant.test",
      password: "senha-errada-123",
      clientType: "WEB",
    });
  assert.ok((await store.findById("tenant-a", created.id))?.lockedUntil);
  assert.equal(
    await operations.authenticate({
      municipalityId: "tenant-a",
      email: "pessoa@tenant.test",
      password: "NovaSenhaSegura-2026",
      clientType: "WEB",
    }),
    null,
  );
});

test("login por host usa o tenant do domínio para ADMIN global e restringe contas comuns", async () => {
  const { operations, store, sent } = makeOperations();
  const created = await operations.createUser(admin, {
    municipalityId: "tenant-a",
    name: "Admin Global",
    email: "plataforma@tenant.test",
    role: "ADMIN",
    unitId: "unidade-a",
  });
  const account = await store.findById("tenant-a", created.id);
  assert.ok(account);
  account.isPlatformAdmin = true;
  await store.saveAccount(account);

  const password = sent[0]?.html.match(
    /Senha temporária: <strong>([^<]+)<\/strong>/,
  )?.[1];
  assert.ok(password);
  const localAdmin = await operations.authenticateByHost({
    host: "tenant-a.test",
    email: "plataforma@tenant.test",
    password,
    clientType: "WEB",
  });
  assert.equal(localAdmin?.isPlatformAdmin, true);
  assert.equal(localAdmin?.role, "ADMIN");
  assert.ok(localAdmin?.scopes.includes("users:manage"));
  assert.equal(localAdmin?.municipalityId, "tenant-a");
  assert.equal(localAdmin?.credentialMunicipalityId, "tenant-a");
  assert.equal(
    await operations.changeFirstAccessPassword({
      principal: localAdmin!,
      currentPassword: password,
      newPassword: "SenhaNovaSegura-2026",
    }),
    true,
  );
  assert.equal(await operations.isSessionCurrent(localAdmin!), false);
  const globalSessionOnTenantB = await operations.authenticateByHost({
    host: "tenant-b.test",
    email: "plataforma@tenant.test",
    password: "SenhaNovaSegura-2026",
    clientType: "WEB",
  });
  assert.equal(globalSessionOnTenantB?.municipalityId, "tenant-b");
  assert.equal(globalSessionOnTenantB?.credentialMunicipalityId, "tenant-a");
  assert.equal(globalSessionOnTenantB?.isPlatformAdmin, true);
  assert.equal(
    await operations.authenticateByHost({
      host: "unregistered.test",
      email: "plataforma@tenant.test",
      password: "SenhaNovaSegura-2026",
      clientType: "WEB",
    }),
    null,
  );
  const unresolvedHostAttempt =
    await operations.authenticateByHostWithDiagnostics({
      host: "unregistered.test",
      email: "plataforma@tenant.test",
      password: "SenhaNovaSegura-2026",
      clientType: "WEB",
    });
  assert.equal(unresolvedHostAttempt.failureReason, "host_without_tenant");

  const regular = await operations.createUser(admin, {
    municipalityId: "tenant-a",
    name: "Gestor Local",
    email: "gestor@tenant.test",
    role: "GESTOR",
    unitId: "unidade-a",
  });
  const regularPassword = sent[1]?.html.match(
    /Senha temporária: <strong>([^<]+)<\/strong>/,
  )?.[1];
  assert.ok(regularPassword);
  const regularAccount = await store.findById("tenant-a", regular.id);
  assert.ok(regularAccount);
  // A flag malformada em um papel comum nunca deve produzir escopo global.
  regularAccount.isPlatformAdmin = true;
  await store.saveAccount(regularAccount);
  const regularLocalSession = await operations.authenticate({
    municipalityId: "tenant-a",
    email: "gestor@tenant.test",
    password: regularPassword,
    clientType: "WEB",
  });
  assert.equal(regularLocalSession?.isPlatformAdmin, false);
  assert.equal(
    await operations.authenticateByHost({
      host: "tenant-b.test",
      email: "gestor@tenant.test",
      password: regularPassword,
      clientType: "WEB",
    }),
    null,
  );
  const wrongPasswordAttempt =
    await operations.authenticateByHostWithDiagnostics({
      host: "tenant-a.test",
      email: "gestor@tenant.test",
      password: "SenhaErrada-2026",
      clientType: "WEB",
    });
  assert.equal(wrongPasswordAttempt.failureReason, "password_mismatch");
  assert.equal(regular.emailStatus, "ENVIADO");
});

test("domínio institucional é atualizado na configuração da prefeitura e não pode duplicar outro tenant", async () => {
  const { operations, store } = makeOperations();
  await operations.configureEmail(admin, {
    senderName: "Vigia Teste",
    senderEmail: "vigia@tenant.test",
    brandName: "Instituição Teste",
    brandColor: "#006B4F",
    appUrl: "https://tenant-a.test",
  });
  assert.equal(
    await operations.institutionalAppUrl("tenant-a"),
    "https://tenant-a.test",
  );
  await operations.configureInstitutionalAppUrl(
    admin,
    "https://acesso.tenant-a.test/",
  );
  assert.equal(
    await operations.institutionalAppUrl("tenant-a"),
    "https://acesso.tenant-a.test",
  );
  await operations.configureEmail(
    { ...admin, municipalityId: "tenant-b" },
    {
      senderName: "Vigia Teste B",
      senderEmail: "vigia@tenant-b.test",
      brandName: "Instituição B",
      brandColor: "#006B4F",
      appUrl: "https://tenant-b.test",
    },
  );
  await assert.rejects(
    operations.configureInstitutionalAppUrl(
      { ...admin, municipalityId: "tenant-a" },
      "https://tenant-b.test",
    ),
    /INSTITUTIONAL_APP_URL_ALREADY_REGISTERED/,
  );
  assert.equal(
    store.emailConfigs.get("tenant-b")?.appUrl,
    "https://tenant-b.test",
  );
});

test("domínio tem uma única fonte persistida no diretório de hosts", async () => {
  const municipalityId = "lagoa-de-itaenga";
  const database = {
    relational: new RelationalMemoryDatabase({
      plataforma: [
        {
          id: "plataforma-vigia",
          prefeitura_id: municipalityId,
          codigo: "VIGIA",
        },
      ],
      municipio: [
        { id: municipalityId, prefeitura_id: municipalityId, nome: "Teste" },
      ],
      prefeitura: [
        {
          id: municipalityId,
          prefeitura_id: municipalityId,
          plataforma_id: "plataforma-vigia",
          municipio_id: municipalityId,
        },
      ],
    }),
    organizations: mockOrganizations,
  };
  const store = new RelationalInstitutionalIdentityStore(database);

  await store.saveEmailConfig(municipalityId, {
    senderName: "Vigia Teste",
    senderEmailEncrypted: "encrypted-email",
    senderEmailLookupHash: "lookup-hash",
    brandName: "Instituição Teste",
    brandColor: "#006B4F",
    appUrl: "https://vigiaplataforma.vercel.app",
  });

  const seed = database.relational.exportSeed();
  const config = seed.configuracao_institucional_prefeitura?.find(
    (row) => row.prefeitura_id === municipalityId,
  );
  const host = seed.tenant_host_directory?.find(
    (row) => row.prefeitura_id === municipalityId,
  );
  assert.ok(config);
  assert.ok(host);
  assert.equal(Object.hasOwn(config, "app_url"), false);
  assert.equal(Object.hasOwn(host, "plataforma_id"), false);
  assert.equal(host?.app_url, "https://vigiaplataforma.vercel.app");
  assert.deepEqual(
    await store.resolveMunicipalityByHost("vigiaplataforma.vercel.app"),
    {
      municipalityId,
      platformId: "plataforma-vigia",
    },
  );
});

test("diagnóstico de login registra motivo seguro sem PII ou credenciais", () => {
  const mutableEnv = process.env as Record<string, string | undefined>;
  const previousNodeEnv = mutableEnv.NODE_ENV;
  const previousConsoleInfo = console.info;
  const logLines: string[] = [];
  try {
    mutableEnv.NODE_ENV = "production";
    console.info = (...args: unknown[]) => {
      logLines.push(String(args[0]));
    };
    auditIdentityEvent(
      {
        method: "POST",
        header: () => undefined,
      },
      "identity_login_failed",
      {
        outcome: "denied",
        clientType: "WEB",
        reason: "password_mismatch",
        diagnosticCode: "INSTITUTIONAL_AUTH_REJECTED",
      },
    );
  } finally {
    console.info = previousConsoleInfo;
    if (previousNodeEnv === undefined) delete mutableEnv.NODE_ENV;
    else mutableEnv.NODE_ENV = previousNodeEnv;
  }

  assert.equal(logLines.length, 1);
  const entry = JSON.parse(logLines[0]!);
  assert.equal(entry.reason, "password_mismatch");
  assert.equal(entry.diagnosticCode, "INSTITUTIONAL_AUTH_REJECTED");
  assert.equal("email" in entry, false);
  assert.equal("password" in entry, false);
  assert.equal("host" in entry, false);
});

test("papel institucional inválido no banco não recebe sessão nem permissões", async () => {
  const { operations, store, sent } = makeOperations();
  const created = await operations.createUser(admin, {
    municipalityId: "tenant-a",
    name: "Conta com vínculo inválido",
    email: "papel-invalido@tenant.test",
    role: "GESTOR",
    unitId: "unidade-a",
  });
  const temporaryPassword = sent[0]?.html.match(
    /Senha temporária: <strong>([^<]+)<\/strong>/,
  )?.[1];
  assert.ok(temporaryPassword);
  const account = await store.findById("tenant-a", created.id);
  assert.ok(account);
  account.role = "PERFIL_ENVIADO_PELO_CLIENTE";
  await store.saveAccount(account);

  assert.equal(
    await operations.authenticate({
      municipalityId: "tenant-a",
      email: "papel-invalido@tenant.test",
      password: temporaryPassword,
      clientType: "WEB",
    }),
    null,
  );
});

test("tenantRouteScope abre alvo da plataforma para ADMIN global e nega usuário comum", async () => {
  async function runScope(
    actor: IdentityPrincipal,
    target: string,
    targetPlatformMatches = true,
  ) {
    const request = {
      user: actor,
      params: { municipalityId: target },
      tenantContext: {
        prefeituraId: target,
        plataformaId: actor.platformId,
        secretariaIds: [],
        unidadeIds: [],
      },
      method: "GET",
      headers: {},
    } as unknown as Request;
    let statusCode = 200;
    let body: unknown;
    let nextCalled = false;
    const response = {
      status(code: number) {
        statusCode = code;
        return this;
      },
      json(payload: unknown) {
        body = payload;
        return this;
      },
    } as unknown as Response;
    await new Promise<void>((resolve) => {
      tenantRouteScope({
        async platformMatches() {
          return targetPlatformMatches;
        },
      })(request, response, (() => {
        nextCalled = true;
        resolve();
      }) as never);
      setImmediate(resolve);
    });
    return { statusCode, body, nextCalled, request };
  }

  const globalAdmin = await runScope(
    {
      ...admin,
      platformId: "platform-1",
      authType: "LOCAL",
      isPlatformAdmin: true,
    },
    "tenant-b",
  );
  assert.equal(globalAdmin.nextCalled, true);
  assert.equal(globalAdmin.request.user?.municipalityId, "tenant-b");
  assert.deepEqual(globalAdmin.request.user?.unidadeIds, []);

  const otherPlatform = await runScope(
    {
      ...admin,
      platformId: "platform-1",
      authType: "LOCAL",
      isPlatformAdmin: true,
    },
    "tenant-b",
    false,
  );
  assert.equal(otherPlatform.nextCalled, false);
  assert.equal(otherPlatform.statusCode, 404);

  const ordinaryUser = await runScope(
    {
      ...admin,
      role: "GESTOR",
      platformId: "platform-1",
      isPlatformAdmin: false,
    },
    "tenant-b",
  );
  assert.equal(ordinaryUser.nextCalled, false);
  assert.equal(ordinaryUser.statusCode, 403);
});

test("transporte Brevo valida HTTP e messageId sem registrar dados do destinatário", async () => {
  const { BrevoInstitutionalEmail } = await import(
    "../../../core/adapters/email/brevo-institutional-email"
  );
  const previousFetch = globalThis.fetch;
  const previousKey = process.env.BREVO_API_KEY;
  const previousSender = process.env.VIGIA_EMAIL_FROM;
  process.env.BREVO_API_KEY = "key-for-test-only";
  process.env.VIGIA_EMAIL_FROM = "vigia@example.test";
  let requestBody = "";
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    requestBody = String(init?.body ?? "");
    return new Response(JSON.stringify({ messageId: "brevo-message-test" }), {
      status: 201,
    });
  }) as typeof fetch;
  try {
    const result = await new BrevoInstitutionalEmail().send({
      municipalityId: "tenant-a",
      to: "pessoa@tenant.test",
      subject: "Teste",
      html: "<p>Teste</p>",
    });
    assert.equal(result.messageId, "brevo-message-test");
    assert.match(requestBody, /pessoa@tenant\.test/);
    globalThis.fetch = (async () =>
      new Response("{}", { status: 500 })) as typeof fetch;
    await assert.rejects(
      () =>
        new BrevoInstitutionalEmail().send({
          municipalityId: "tenant-a",
          to: "pessoa@tenant.test",
          subject: "Teste",
          html: "<p>Teste</p>",
        }),
      /EMAIL_PROVIDER_HTTP_500/,
    );
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.BREVO_API_KEY;
    else process.env.BREVO_API_KEY = previousKey;
    if (previousSender === undefined) delete process.env.VIGIA_EMAIL_FROM;
    else process.env.VIGIA_EMAIL_FROM = previousSender;
  }
});

test("link de acesso usa URL institucional e nunca fallback global", async () => {
  const { temporaryPasswordEmail } = await import(
    "../../../core/adapters/email/brevo-institutional-email"
  );
  const previousUrl = process.env.VIGIA_PUBLIC_URL;
  process.env.VIGIA_PUBLIC_URL = "https://dominio-global.example";
  try {
    const withoutInstitutionUrl = temporaryPasswordEmail({
      name: "Pessoa",
      password: "Senha-teste-123",
      municipalityName: "Prefeitura teste",
    });
    assert.doesNotMatch(withoutInstitutionUrl.html, /dominio-global\.example/);

    const withInstitutionUrl = temporaryPasswordEmail({
      name: "Pessoa",
      password: "Senha-teste-123",
      municipalityName: "Prefeitura teste",
      appUrl: "https://acesso.prefeitura.example",
    });
    assert.match(withInstitutionUrl.html, /acesso\.prefeitura\.example/);
  } finally {
    if (previousUrl === undefined) delete process.env.VIGIA_PUBLIC_URL;
    else process.env.VIGIA_PUBLIC_URL = previousUrl;
  }
});
