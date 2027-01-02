"use client";

import { useState, type FormEvent } from "react";
import { roleLabels, type Role } from "@/app/shared/identidade/permissions";

export function createProfileUpdatePayload(
  name: string,
  currentPassword: string,
  newPassword: string,
  avatarReference: string,
) {
  return {
    name,
    avatarReference: avatarReference.trim() || null,
    ...(currentPassword ? { currentPassword, newPassword } : {}),
  };
}

export function ProfileEditor({
  initialName,
  email,
  initialRole,
  municipalityName,
  initialAvatarReference,
}: {
  initialName: string;
  email: string;
  initialRole: Role;
  municipalityName: string;
  initialAvatarReference: string | null;
}) {
  const [name, setName] = useState(initialName);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [avatarReference, setAvatarReference] = useState(
    initialAvatarReference ?? "",
  );
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (Boolean(currentPassword) !== Boolean(newPassword)) {
      setError("Preencha a senha atual e a nova senha juntas.");
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError("A confirmação da nova senha não corresponde.");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch("/api/auth/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(
          createProfileUpdatePayload(
            name,
            currentPassword,
            newPassword,
            avatarReference,
          ),
        ),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string | { message?: unknown };
      };
      if (!response.ok) {
        const message =
          typeof payload.error === "string"
            ? payload.error
            : payload.error && typeof payload.error.message === "string"
              ? payload.error.message
              : "Não foi possível salvar as alterações do perfil.";
        throw new Error(message);
      }
      window.location.reload();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível salvar as alterações do perfil.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,0.7fr)]">
      <form
        onSubmit={save}
        className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
      >
        <div>
          <h2 className="text-lg font-semibold text-slate-950">
            Dados pessoais
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Altere seu nome ou atualize sua senha institucional.
          </p>
        </div>
        <label className="block text-sm font-semibold text-slate-700">
          Nome completo
          <input
            required
            minLength={2}
            maxLength={120}
            autoComplete="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="mt-1 h-11 w-full rounded-lg border border-slate-300 px-3 font-normal outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
          />
        </label>
        <label className="block text-sm font-semibold text-slate-700">
          Referência externa da foto (opcional)
          <input
            type="url"
            maxLength={2048}
            inputMode="url"
            autoComplete="url"
            value={avatarReference}
            onChange={(event) => setAvatarReference(event.target.value)}
            placeholder="https://…"
            className="mt-1 h-11 w-full rounded-lg border border-slate-300 px-3 font-normal outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
          />
          <span className="mt-1 block text-xs font-normal text-slate-500">
            Use uma URL HTTPS. A plataforma guarda somente a referência; não
            envia nem hospeda arquivos de imagem.
          </span>
        </label>
        <label className="block text-sm font-semibold text-slate-700">
          Senha atual
          <input
            type="password"
            minLength={8}
            maxLength={256}
            autoComplete="current-password"
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            className="mt-1 h-11 w-full rounded-lg border border-slate-300 px-3 font-normal outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
          />
        </label>
        <label className="block text-sm font-semibold text-slate-700">
          Nova senha
          <input
            type="password"
            minLength={12}
            maxLength={256}
            autoComplete="new-password"
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            className="mt-1 h-11 w-full rounded-lg border border-slate-300 px-3 font-normal outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
          />
          <span className="mt-1 block text-xs font-normal text-slate-500">
            Para trocar a senha, informe a senha atual e use ao menos 12
            caracteres na nova.
          </span>
        </label>
        <label className="block text-sm font-semibold text-slate-700">
          Confirmar nova senha
          <input
            type="password"
            minLength={12}
            maxLength={256}
            autoComplete="new-password"
            value={confirmNewPassword}
            onChange={(event) => setConfirmNewPassword(event.target.value)}
            className="mt-1 h-11 w-full rounded-lg border border-slate-300 px-3 font-normal outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
          />
        </label>
        {error && (
          <p
            role="alert"
            className="rounded-lg bg-red-50 p-3 text-sm text-red-800"
          >
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={saving}
          className="min-h-11 rounded-lg bg-brand-primary px-5 text-sm font-semibold text-brand-primary-contrast hover:bg-brand-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary disabled:opacity-60"
        >
          {saving ? "Salvando…" : "Salvar alterações"}
        </button>
      </form>

      <aside className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div>
          <h2 className="text-lg font-semibold text-slate-950">
            Sessão institucional
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Dados de acesso e município vinculados à sessão atual.
          </p>
        </div>
        <dl className="space-y-4 text-sm">
          <div>
            <dt className="font-semibold text-slate-700">E-mail</dt>
            <dd className="mt-1 break-all text-slate-600">{email}</dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-700">Perfil ativo</dt>
            <dd className="mt-1 text-slate-600">{roleLabels[initialRole]}</dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-700">Município</dt>
            <dd className="mt-1 text-slate-600">{municipalityName}</dd>
          </div>
        </dl>
      </aside>
    </div>
  );
}
