"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { browserApi } from "@/app/api/browser-services";
import {
  getRoleHomeRoute,
  type Role,
} from "@/app/shared/identidade/permissions";

export default function FirstAccessPage() {
  const router = useRouter();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (newPassword !== confirmation) {
      setError("As senhas não coincidem.");
      return;
    }
    setSaving(true);
    try {
      const municipalityId =
        new URLSearchParams(window.location.search).get("municipalityId") ?? "";
      const result = await browserApi.changeFirstAccessPassword({
        municipalityId,
        currentPassword,
        newPassword,
      });
      router.replace(getRoleHomeRoute(result.user.role as Role));
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível alterar a senha.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 px-4 py-10">
      <section className="w-full max-w-md rounded-[var(--radius-default)] border border-slate-200 bg-white p-8 shadow-sm">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-800">
          VIGIA+
        </p>
        <h1 className="mt-3 text-2xl font-bold text-slate-950">
          Crie sua senha pessoal
        </h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Esta etapa é obrigatória para proteger sua conta institucional.
        </p>
        <form onSubmit={submit} className="mt-7 space-y-4">
          <PasswordField
            label="Senha temporária recebida por e-mail"
            value={currentPassword}
            onChange={setCurrentPassword}
            autoComplete="current-password"
          />
          <PasswordField
            label="Nova senha (mínimo de 12 caracteres)"
            value={newPassword}
            onChange={setNewPassword}
            autoComplete="new-password"
            minLength={12}
          />
          <PasswordField
            label="Confirme a nova senha"
            value={confirmation}
            onChange={setConfirmation}
            autoComplete="new-password"
            minLength={12}
          />
          {error && (
            <p
              role="alert"
              className="rounded-[var(--radius-default)] bg-red-50 p-3 text-sm text-red-800"
            >
              {error}
            </p>
          )}
          <button
            disabled={saving}
            className="h-11 w-full rounded-[var(--radius-default)] bg-emerald-800 px-4 font-semibold text-white disabled:opacity-60"
          >
            {saving ? "Salvando…" : "Salvar nova senha"}
          </button>
        </form>
      </section>
    </main>
  );
}

function PasswordField({
  label,
  value,
  onChange,
  autoComplete,
  minLength = 8,
}: {
  label: string;
  value: string;
  onChange(value: string): void;
  autoComplete: string;
  minLength?: number;
}) {
  return (
    <label className="block text-sm font-semibold text-slate-700">
      {label}
      <input
        required
        type="password"
        minLength={minLength}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete={autoComplete}
        className="mt-1 h-11 w-full rounded-[var(--radius-default)] border border-slate-300 px-3"
      />
    </label>
  );
}
