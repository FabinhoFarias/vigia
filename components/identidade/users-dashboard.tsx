"use client";

import { useMemo, useState, type FormEvent } from "react";
import {
  MetricCard,
  PageHeading,
  Panel,
} from "@/components/plataforma/dashboard-ui";
import {
  roleLabels,
  roles,
  type Role,
} from "@/app/shared/identidade/permissions";
import type { AccountStatus, UserAccount, UserForm } from "@/app/api/contracts";
import {
  operationalFunctions,
  type OperationalFunction,
} from "@/app/api/contracts";
import {
  createInstitutionalUserAction,
  reissueInstitutionalCredentialsAction,
  setInstitutionalUserStatusAction,
  updateInstitutionalUserAction,
} from "@/app/(dashboard)/usuarios/actions";

const functionLabels: Record<OperationalFunction, string> = {
  CAMPO: "Operação de campo",
  DIGITACAO: "Digitação de fichas",
  LABORATORIO: "Laboratório / amostras",
  LARVICIDA: "Aplicação de larvicida",
  PONTO_ESTRATEGICO: "Pontos estratégicos",
};

const blankForm: UserForm = {
  name: "",
  email: "",
  cpf: "",
  role: "PROFISSIONAL_APS",
  territory: "",
  mfa: false,
  operationalFunctions: [],
};

function maskCpf(cpf: string) {
  if (cpf.length < 2) return "não informado";
  return `***.***.***-${cpf.slice(-2)}`;
}

function isValidCpf(cpf: string) {
  if (!cpf) return true;
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;

  const calculateDigit = (length: number) => {
    const sum = cpf
      .slice(0, length)
      .split("")
      .reduce((total, digit, index) => {
        return total + Number(digit) * (length + 1 - index);
      }, 0);
    const remainder = (sum * 10) % 11;
    return remainder === 10 ? 0 : remainder;
  };

  return (
    calculateDigit(9) === Number(cpf[9]) &&
    calculateDigit(10) === Number(cpf[10])
  );
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toLocaleUpperCase("pt-BR");
}

function roleStyle(role: Role) {
  if (role === "ADMIN") return "bg-slate-900 text-white";
  if (role === "GESTOR") return "bg-blue-50 text-blue-800";
  if (role === "EPIDEMIOLOGISTA") return "bg-indigo-50 text-indigo-800";
  if (role === "AGENTE_CAMPO")
    return "bg-brand-primary-soft text-brand-primary-ink";
  return "bg-slate-100 text-slate-700";
}

function formatLastSync(lastSync?: string) {
  if (!lastSync) return { label: "Não se aplica", recent: false };
  const [date] = lastSync.split(", ");
  const [day, month, year] = date.split("/").map(Number);
  const syncDate = new Date(year, month - 1, day);
  const currentDate = new Date(2026, 9, 7);
  const daysAgo = Math.round(
    (currentDate.getTime() - syncDate.getTime()) / 86_400_000,
  );
  return {
    label:
      daysAgo === 0
        ? `Hoje, ${lastSync.split(", ")[1]}`
        : `${lastSync} · há ${daysAgo} dia(s)`,
    recent: daysAgo <= 1,
  };
}

export function UsersDashboard({
  initialUsers,
  unitOptions = [],
  municipalityName,
  municipalityState,
}: {
  initialUsers: UserAccount[];
  unitOptions?: Array<{ id: string; name: string; secretariaId: string }>;
  municipalityName: string;
  municipalityState: string;
}) {
  const [users, setUsers] = useState(initialUsers);
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("Todos os perfis");
  const [territoryFilter, setTerritoryFilter] = useState(
    "Todos os territórios",
  );
  const [statusFilter, setStatusFilter] = useState("Todos os status");
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [form, setForm] = useState<UserForm>(blankForm);
  const [formError, setFormError] = useState("");
  const [actionNotice, setActionNotice] = useState("");

  const municipalUsers = useMemo(
    () => users.filter((user) => user.municipality === municipalityName),
    [users, municipalityName],
  );

  const filteredUsers = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase("pt-BR");
    return municipalUsers.filter((user) => {
      const matchesQuery =
        !normalizedQuery ||
        [user.name, user.email, maskCpf(user.cpf), roleLabels[user.role]].some(
          (value) => value.toLocaleLowerCase("pt-BR").includes(normalizedQuery),
        );
      const matchesRole =
        roleFilter === "Todos os perfis" || user.role === roleFilter;
      const matchesTerritory =
        territoryFilter === "Todos os territórios" ||
        user.territory === territoryFilter;
      const matchesStatus =
        statusFilter === "Todos os status" || user.status === statusFilter;
      return matchesQuery && matchesRole && matchesTerritory && matchesStatus;
    });
  }, [municipalUsers, query, roleFilter, statusFilter, territoryFilter]);

  const activeCount = municipalUsers.filter(
    (user) => user.status === "Ativo",
  ).length;
  const agentCount = municipalUsers.filter(
    (user) => user.role === "AGENTE_CAMPO",
  ).length;
  const mfaCount = municipalUsers.filter(
    (user) => user.mfa && user.status === "Ativo",
  ).length;
  const syncedToday = municipalUsers.filter(
    (user) =>
      user.role === "AGENTE_CAMPO" && user.lastSync?.startsWith("07/10/2026"),
  ).length;
  const roleDistribution = `${municipalUsers.filter((user) => user.role === "GESTOR").length} gestores · ${municipalUsers.filter((user) => user.role === "EPIDEMIOLOGISTA").length} epidemiologistas · ${municipalUsers.filter((user) => user.role === "PROFISSIONAL_APS").length} APS · ${municipalUsers.filter((user) => user.role === "ADMIN").length} admins`;

  const openCreateForm = () => {
    setEditingUser(null);
    setForm({ ...blankForm });
    setFormError("");
    setIsEditorOpen(true);
  };

  const openEditForm = (user: UserAccount) => {
    const persistedUnitIds = (user as UserAccount & { unidadeIds?: string[] })
      .unidadeIds;
    const selectedUnitId =
      persistedUnitIds?.[0] ??
      unitOptions.find((unit) => unit.name === user.territory)?.id ??
      "";
    setEditingUser(user);
    setForm({
      name: user.name,
      email: user.email,
      cpf: user.cpf,
      role: user.role,
      territory: selectedUnitId,
      // The stored flag is enrollment state; it is not an enforcement policy.
      mfa: false,
      operationalFunctions: user.operationalFunctions ?? [],
    });
    setFormError("");
    setIsEditorOpen(true);
  };

  const saveUser = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = form.name.trim();
    const email = form.email.trim().toLocaleLowerCase("pt-BR");
    const duplicateEmail = users.some(
      (user) =>
        user.email.toLocaleLowerCase("pt-BR") === email &&
        user.id !== editingUser?.id,
    );

    if (name.length < 2) {
      setFormError("Informe o nome completo do usuário.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setFormError("Informe um endereço de e-mail válido.");
      return;
    }
    if (duplicateEmail) {
      setFormError("Já existe um usuário cadastrado com este e-mail.");
      return;
    }
    if (!isValidCpf(form.cpf) && form.cpf !== editingUser?.cpf) {
      setFormError("Informe um CPF válido ou deixe o campo em branco.");
      return;
    }
    if (!form.territory) {
      setFormError(
        "Selecione o território ou unidade de saúde vinculada ao usuário.",
      );
      return;
    }
    if (
      !editingUser &&
      !unitOptions.some((unit) => unit.id === form.territory)
    ) {
      setFormError(`Selecione uma unidade vinculada a ${municipalityName}.`);
      return;
    }

    const unit = unitOptions.find((item) => item.id === form.territory);
    if (!unit) {
      setFormError(`Selecione uma unidade vinculada a ${municipalityName}.`);
      return;
    }
    if (editingUser) {
      const result = await updateInstitutionalUserAction(editingUser.id, {
        name,
        email,
        role: form.role,
        unitId: unit.id,
        cpf: form.cpf,
        operationalFunctions: form.operationalFunctions,
      });
      if (!result.ok) {
        setFormError(result.message);
        return;
      }
      setUsers((current) =>
        current.map((user) =>
          user.id === editingUser.id
            ? {
                ...user,
                name: result.user.name,
                email: result.user.email,
                cpf: result.user.cpf,
                role: result.user.role,
                territory: unit.name,
                mfa: result.user.mfaEnabled,
                operationalFunctions: result.user.operationalFunctions,
                municipality: municipalityName,
              }
            : user,
        ),
      );
      setActionNotice(`Perfil de ${name} atualizado.`);
    } else {
      const result = await createInstitutionalUserAction({
        name,
        email,
        role: form.role,
        unitId: unit.id,
        cpf: form.cpf,
        operationalFunctions: form.operationalFunctions,
      });
      if (!result.ok) {
        setFormError(result.message);
        return;
      }
      const newUser: UserAccount = {
        id: result.user.id,
        ...form,
        name,
        email,
        territory: unit.name,
        municipality: municipalityName,
        status: "Ativo",
        lastAccess: "Ainda não acessou",
      };
      setUsers((current) => [newUser, ...current]);
      setActionNotice(
        result.emailStatus === "ENVIADO"
          ? `Usuário ${name} cadastrado. As credenciais temporárias foram enviadas por e-mail.`
          : `Usuário ${name} foi criado, mas o envio do e-mail falhou. Revise a configuração de e-mail antes de liberar o acesso.`,
      );
    }
    setEditingUser(null);
    setIsEditorOpen(false);
  };

  const toggleUserStatus = async (user: UserAccount) => {
    const nextStatus: AccountStatus =
      user.status === "Ativo" ? "Inativo" : "Ativo";
    const result = await setInstitutionalUserStatusAction(
      user.id,
      nextStatus === "Ativo" ? "ATIVO" : "INATIVO",
    );
    if (!result.ok) {
      setActionNotice(result.message);
      return;
    }
    setUsers((current) =>
      current.map((item) =>
        item.id === user.id
          ? { ...item, status: result.active ? "Ativo" : "Inativo" }
          : item,
      ),
    );
    setActionNotice(
      `Acesso de ${user.name} ${nextStatus === "Ativo" ? "ativado" : "desativado"}.`,
    );
  };

  const resetPassword = async (user: UserAccount) => {
    const result = await reissueInstitutionalCredentialsAction(user.id);
    if (!result.ok) {
      setActionNotice(
        result.message ?? "Não foi possível reenviar as credenciais.",
      );
      return;
    }
    setActionNotice(
      result.emailStatus === "ENVIADO"
        ? `Uma nova senha temporária foi enviada para ${user.email}.`
        : "A senha temporária foi renovada, mas o envio falhou. Confira a configuração de e-mail.",
    );
  };

  return (
    <div>
      <PageHeading
        eyebrow={`Administração · ${municipalityName}, ${municipalityState} · Controle de acesso`}
        title="Gestão de usuários"
        description="Gerencie contas, perfis e vínculos territoriais dos profissionais com acesso à plataforma."
        action={
          <button
            type="button"
            onClick={openCreateForm}
            className="min-h-10 bg-brand-primary px-4 text-sm font-semibold text-brand-primary-contrast hover:bg-brand-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
          >
            Cadastrar usuário
          </button>
        }
      />

      <section
        aria-label="Métricas de acesso"
        className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
      >
        <MetricCard
          label="Usuários ativos no município"
          value={`${activeCount}`}
          detail={`${municipalUsers.length} contas cadastradas`}
        />
        <MetricCard
          label="Agentes de campo"
          value={`${agentCount}`}
          detail={roleDistribution}
        />
        <MetricCard
          label="MFA habilitado"
          value={`${mfaCount} de ${activeCount}`}
          detail="Contas ativas com autenticação multifator"
        />
        <MetricCard
          label="Agentes sincronizados hoje"
          value={`${syncedToday} de ${agentCount}`}
          detail="Última sincronização do aplicativo móvel"
        />
      </section>

      <Panel
        title="Usuários cadastrados"
        description={`${filteredUsers.length} resultado(s) · instância municipal de ${municipalityName}`}
        action={
          <span className="bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
            Acesso administrativo
          </span>
        }
      >
        <div className="mb-5 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <div className="xl:col-span-1">
            <label
              htmlFor="user-search"
              className="mb-1.5 block text-xs font-medium text-slate-600"
            >
              Buscar usuário
            </label>
            <input
              id="user-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Nome, e-mail ou CPF"
              className="min-h-10 w-full border border-slate-200 px-3 text-sm outline-none placeholder:text-slate-400 focus:border-brand-primary focus:ring-2 focus:ring-brand-primary"
            />
          </div>
          <div>
            <label
              htmlFor="role-filter"
              className="mb-1.5 block text-xs font-medium text-slate-600"
            >
              Perfil
            </label>
            <select
              id="role-filter"
              value={roleFilter}
              onChange={(event) => setRoleFilter(event.target.value)}
              className="min-h-10 w-full border border-slate-200 bg-white px-3 text-sm outline-none focus:border-brand-primary focus:ring-2 focus:ring-brand-primary"
            >
              <option>Todos os perfis</option>
              {roles.map((role) => (
                <option key={role} value={role}>
                  {roleLabels[role]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="territory-filter"
              className="mb-1.5 block text-xs font-medium text-slate-600"
            >
              Unidade / território
            </label>
            <select
              id="territory-filter"
              value={territoryFilter}
              onChange={(event) => setTerritoryFilter(event.target.value)}
              className="min-h-10 w-full border border-slate-200 bg-white px-3 text-sm outline-none focus:border-brand-primary focus:ring-2 focus:ring-brand-primary"
            >
              <option>Todos os territórios</option>
              {[...new Set(municipalUsers.map((user) => user.territory))]
                .sort((a, b) => a.localeCompare(b, "pt-BR"))
                .map((territory) => (
                  <option key={territory}>{territory}</option>
                ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="status-filter"
              className="mb-1.5 block text-xs font-medium text-slate-600"
            >
              Status
            </label>
            <select
              id="status-filter"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              className="min-h-10 w-full border border-slate-200 bg-white px-3 text-sm outline-none focus:border-brand-primary focus:ring-2 focus:ring-brand-primary"
            >
              <option>Todos os status</option>
              <option>Ativo</option>
              <option>Inativo</option>
            </select>
          </div>
        </div>

        {actionNotice && (
          <div
            role="status"
            className="mb-4 flex items-center justify-between gap-3 border-l-2 border-brand-primary bg-brand-primary-soft px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
          >
            <span>{actionNotice}</span>
            <button
              type="button"
              onClick={() => setActionNotice("")}
              aria-label="Fechar aviso"
              className="px-1 text-brand-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
            >
              ×
            </button>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1120px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wide text-slate-500">
                <th className="py-3 pr-4 font-semibold">Usuário</th>
                <th className="py-3 pr-4 font-semibold">Perfil / papel</th>
                <th className="py-3 pr-4 font-semibold">
                  Território atribuído
                </th>
                <th className="py-3 pr-4 font-semibold">Autenticação MFA</th>
                <th className="py-3 pr-4 font-semibold">Último acesso</th>
                <th className="py-3 pr-4 font-semibold">Sincronização app</th>
                <th className="py-3 pr-4 font-semibold">Status</th>
                <th className="py-3 font-semibold">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredUsers.map((user) => {
                const sync = formatLastSync(user.lastSync);
                return (
                  <tr
                    key={user.id}
                    className={`align-top hover:bg-slate-50 ${user.status === "Inativo" ? "opacity-65" : ""}`}
                  >
                    <td className="py-4 pr-4">
                      <div className="flex min-w-[230px] items-center gap-3">
                        <span className="grid h-9 w-9 shrink-0 place-items-center bg-slate-100 text-xs font-semibold text-slate-700">
                          {initials(user.name)}
                        </span>
                        <span className="min-w-0">
                          <span className="block font-semibold text-slate-900">
                            {user.name}
                          </span>
                          <span className="mt-0.5 block truncate text-xs text-slate-500">
                            {user.email}
                          </span>
                          <span className="mt-0.5 block text-[11px] text-slate-400">
                            CPF {maskCpf(user.cpf)}
                          </span>
                        </span>
                      </div>
                    </td>
                    <td className="py-4 pr-4">
                      <span
                        className={`inline-flex max-w-[190px] px-2 py-1 text-xs font-semibold ${roleStyle(user.role)}`}
                      >
                        {roleLabels[user.role]}
                      </span>
                      {user.operationalFunctions &&
                        user.operationalFunctions.length > 0 && (
                          <span className="mt-1 block max-w-[220px] text-[11px] leading-4 text-slate-500">
                            {user.operationalFunctions
                              .map((item) => functionLabels[item])
                              .join(" · ")}
                          </span>
                        )}
                    </td>
                    <td className="py-4 pr-4">
                      <span className="block max-w-[190px] text-slate-700">
                        {user.territory}
                      </span>
                      <span className="mt-0.5 block text-xs text-slate-500">
                        {user.municipality} · PE
                      </span>
                    </td>
                    <td className="py-4 pr-4">
                      <span
                        className={`inline-flex px-2 py-1 text-xs font-semibold ${user.mfa ? "bg-blue-50 text-blue-800" : "bg-slate-100 text-slate-600"}`}
                      >
                        {user.mfa ? "MFA ativo" : "Pendente"}
                      </span>
                    </td>
                    <td className="whitespace-nowrap py-4 pr-4 text-xs text-slate-600">
                      {user.lastAccess}
                    </td>
                    <td className="py-4 pr-4">
                      {user.lastSync ? (
                        <span className="text-xs text-slate-600">
                          {sync.label}
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">
                          Não se aplica
                        </span>
                      )}
                    </td>
                    <td className="py-4 pr-4">
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-medium ${user.status === "Ativo" ? "text-slate-700" : "text-slate-500"}`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${user.status === "Ativo" ? "bg-blue-700" : "bg-slate-400"}`}
                        />
                        {user.status}
                      </span>
                    </td>
                    <td className="py-4">
                      <div className="flex min-w-[210px] flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditForm(user)}
                          className="border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          Editar perfil
                        </button>
                        <button
                          type="button"
                          onClick={() => resetPassword(user)}
                          className="border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          Redefinir senha
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleUserStatus(user)}
                          className={`border px-2 py-1 text-xs font-medium ${user.status === "Ativo" ? "border-slate-200 text-slate-600 hover:bg-slate-100" : "border-blue-200 text-blue-800 hover:bg-blue-50"}`}
                        >
                          {user.status === "Ativo" ? "Desativar" : "Reativar"}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredUsers.length === 0 && (
                <tr>
                  <td
                    colSpan={8}
                    className="py-12 text-center text-sm text-slate-500"
                  >
                    Nenhum usuário corresponde aos filtros selecionados.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-xs leading-5 text-slate-500">
          CPFs são mascarados para reduzir a exposição de dados pessoais. Os
          dados desta listagem são demonstrativos.
        </p>
      </Panel>

      {isEditorOpen && (
        <UserEditor
          key={editingUser?.id ?? "new-user"}
          editing={editingUser !== null}
          form={form}
          error={formError}
          unitOptions={unitOptions}
          onChange={setForm}
          onClose={() => {
            setEditingUser(null);
            setFormError("");
            setIsEditorOpen(false);
          }}
          onSubmit={saveUser}
        />
      )}
    </div>
  );
}

function UserEditor({
  editing,
  form,
  error,
  unitOptions,
  onChange,
  onClose,
  onSubmit,
}: {
  editing: boolean;
  form: UserForm;
  error: string;
  unitOptions: Array<{ id: string; name: string; secretariaId: string }>;
  onChange: (form: UserForm) => void;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <div
      className="fixed inset-0 z-[300] flex items-end justify-center bg-slate-950/40 p-0 sm:items-center sm:p-5"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="user-editor-title"
        className="max-h-[95dvh] w-full max-w-2xl overflow-y-auto border border-slate-200 bg-white p-5 sm:p-7"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-primary">
              Controle de acesso
            </p>
            <h2
              id="user-editor-title"
              className="mt-2 text-xl font-bold text-slate-950"
            >
              {editing ? "Editar usuário" : "Cadastrar usuário"}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Defina o perfil, o território de atuação e os requisitos de
              autenticação.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar formulário"
            className="grid h-9 w-9 shrink-0 place-items-center border border-slate-200 text-lg text-slate-500 hover:bg-slate-50"
          >
            ×
          </button>
        </div>

        <form className="mt-6 space-y-4" onSubmit={onSubmit}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="user-name"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                Nome completo
              </label>
              <input
                id="user-name"
                required
                minLength={2}
                value={form.name}
                onChange={(event) =>
                  onChange({ ...form, name: event.target.value })
                }
                autoComplete="name"
                className="min-h-11 w-full border border-slate-200 px-3 text-sm outline-none focus:border-brand-primary focus:ring-2 focus:ring-brand-primary"
              />
            </div>
            <div>
              <label
                htmlFor="user-email"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                E-mail institucional
              </label>
              <input
                id="user-email"
                required
                type="email"
                value={form.email}
                onChange={(event) =>
                  onChange({ ...form, email: event.target.value })
                }
                autoComplete="email"
                className="min-h-11 w-full border border-slate-200 px-3 text-sm outline-none focus:border-brand-primary focus:ring-2 focus:ring-brand-primary"
              />
            </div>
            <div>
              <label
                htmlFor="user-cpf"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                CPF
              </label>
              <input
                id="user-cpf"
                inputMode="numeric"
                maxLength={11}
                value={form.cpf}
                onChange={(event) =>
                  onChange({
                    ...form,
                    cpf: event.target.value.replace(/\D/g, "").slice(0, 11),
                  })
                }
                placeholder="Somente números"
                className="min-h-11 w-full border border-slate-200 px-3 text-sm outline-none focus:border-brand-primary focus:ring-2 focus:ring-brand-primary"
              />
            </div>
            <div>
              <label
                htmlFor="user-role"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                Perfil / papel
              </label>
              <select
                id="user-role"
                value={form.role}
                onChange={(event) =>
                  onChange({ ...form, role: event.target.value as Role })
                }
                className="min-h-11 w-full border border-slate-200 bg-white px-3 text-sm outline-none focus:border-brand-primary focus:ring-2 focus:ring-brand-primary"
              >
                {roles.map((role) => (
                  <option key={role} value={role}>
                    {role} · {roleLabels[role]}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label
                htmlFor="user-territory"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                Território / unidade / microárea
              </label>
              <select
                id="user-territory"
                required
                value={form.territory}
                onChange={(event) =>
                  onChange({ ...form, territory: event.target.value })
                }
                className="min-h-11 w-full border border-slate-200 bg-white px-3 text-sm outline-none focus:border-brand-primary focus:ring-2 focus:ring-brand-primary"
              >
                <option value="">Selecione o território de atuação</option>
                {unitOptions.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {unit.name}
                  </option>
                ))}
              </select>
            </div>
            <fieldset className="sm:col-span-2 border border-slate-200 p-3">
              <legend className="px-1 text-sm font-medium text-slate-700">
                Funções operacionais
              </legend>
              <p className="mb-3 text-xs text-slate-500">
                Um ACE pode acumular funções diferentes na operação municipal.
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {operationalFunctions.map((operation) => (
                  <label
                    key={operation}
                    className="flex items-center gap-2 text-sm text-slate-700"
                  >
                    <input
                      type="checkbox"
                      checked={form.operationalFunctions.includes(operation)}
                      onChange={(event) =>
                        onChange({
                          ...form,
                          operationalFunctions: event.target.checked
                            ? [...form.operationalFunctions, operation]
                            : form.operationalFunctions.filter(
                                (item) => item !== operation,
                              ),
                        })
                      }
                      className="h-4 w-4 accent-brand-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
                    />
                    {functionLabels[operation]}
                  </label>
                ))}
              </div>
            </fieldset>
          </div>

          <section className="border border-slate-200 bg-slate-50 p-3">
            <h3 className="text-sm font-medium text-slate-800">
              Autenticação multifator (MFA)
            </h3>
            <p className="mt-1 text-xs leading-5 text-slate-600">
              O estado exibido na lista indica se o usuário configurou MFA. A
              política para exigir essa configuração ainda não está disponível;
              salvar este cadastro não ativa nem exige MFA.
            </p>
          </section>

          {error && (
            <p
              role="alert"
              className="border-l-2 border-red-700 bg-red-50 px-3 py-2 text-sm text-red-800"
            >
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="min-h-10 border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="min-h-10 bg-brand-primary px-4 text-sm font-semibold text-brand-primary-contrast hover:bg-brand-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
            >
              {editing ? "Salvar alterações" : "Cadastrar usuário"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
