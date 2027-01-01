"use client";

import { useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { browserApi } from "@/app/api/browser-services";
import { LoginWelcomeMessage } from "@/components/plataforma/login-welcome-message";
import {
  getPostLoginRoute,
  roleLabels,
  roles,
  type Role,
} from "@/app/shared/identidade/permissions";

export function LoginForm({
  allowDemoRoleSelection,
}: {
  allowDemoRoleSelection: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [password, setPassword] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>(() =>
    searchParams.get("redirect") === "/simulacao" ? "ADMIN" : "GESTOR",
  );
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [welcomeName, setWelcomeName] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const session = await browserApi.login({
        email,
        password,
        ...(allowDemoRoleSelection ? { role } : {}),
      });
      const destination = session.user.mustChangePassword
        ? `/primeiro-acesso?municipalityId=${encodeURIComponent(session.user.municipalityId)}`
        : getPostLoginRoute(
            session.user.role as Role,
            searchParams.get("redirect"),
          );
      const emailName =
        email
          .trim()
          .split("@")[0]
          ?.replace(/[._-]+/g, " ")
          .trim() || "usuário";
      setWelcomeName(session.user.name?.trim() || emailName);
      window.setTimeout(() => router.replace(destination), 2500);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao entrar.");
    } finally {
      setLoading(false);
    }
  }

  if (welcomeName) {
    return <LoginWelcomeMessage userName={welcomeName} />;
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 px-4 py-10">
      <section className="w-full max-w-md border border-slate-200 bg-white p-8 shadow-sm">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-800">
          VIGIA+
        </p>
        <h1 className="mt-3 text-2xl font-bold text-slate-950">
          Entrar na plataforma
        </h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          {allowDemoRoleSelection
            ? "Entre com sua conta institucional ou use o acesso demonstrativo."
            : "Entre com sua conta institucional. Seu perfil e suas permissões são carregados da instituição."}
        </p>
        {searchParams.get("sessao") === "expirada" && (
          <p
            role="status"
            className="mt-4 rounded-[var(--radius-default)] border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"
          >
            Sua sessão expirou. Entre novamente para continuar.
          </p>
        )}
        {searchParams.get("sessao") === "necessaria" && (
          <p
            role="status"
            className="mt-4 rounded-[var(--radius-default)] border border-blue-200 bg-blue-50 p-3 text-sm text-blue-950"
          >
            Entre com sua conta para acessar essa página.
          </p>
        )}
        <form onSubmit={submit} className="mt-7 space-y-4">
          <label className="block text-sm font-semibold text-slate-700">
            E-mail
            <input
              required
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="username"
              className="mt-1 h-11 w-full border border-slate-300 bg-white px-3 text-slate-700"
            />
          </label>
          {allowDemoRoleSelection && (
            <label className="block text-sm font-semibold text-slate-700">
              Perfil demonstrativo
              <select
                value={role}
                onChange={(event) => setRole(event.target.value as Role)}
                className="mt-1 h-11 w-full border border-slate-300 bg-white px-3"
              >
                {roles.map((option) => (
                  <option key={option} value={option}>
                    {roleLabels[option]}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="block text-sm font-semibold text-slate-700">
            Senha
            <input
              required
              minLength={8}
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="mt-1 h-11 w-full border border-slate-300 px-3"
              autoComplete="current-password"
            />
          </label>
          {error && (
            <p role="alert" className="bg-red-50 p-3 text-sm text-red-800">
              {error}
            </p>
          )}
          <button
            disabled={loading}
            className="h-11 w-full bg-emerald-800 px-4 font-semibold text-white disabled:opacity-60"
          >
            {loading ? "Entrando…" : "Entrar"}
          </button>
        </form>
      </section>
    </main>
  );
}
