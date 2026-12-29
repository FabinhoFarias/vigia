"use client";

import { useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { browserApi } from "@/app/api/browser-services";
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
  const [municipalityId, setMunicipalityId] = useState("");
  const [role, setRole] = useState<Role>(() =>
    searchParams.get("redirect") === "/simulacao" ? "ADMIN" : "GESTOR",
  );
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const session = await browserApi.login({
        email,
        password,
        ...(municipalityId.trim()
          ? { municipalityId: municipalityId.trim() }
          : {}),
        ...(allowDemoRoleSelection && !municipalityId.trim() ? { role } : {}),
      });
      if (session.user.mustChangePassword) {
        router.replace(
          `/primeiro-acesso?municipalityId=${encodeURIComponent(session.user.municipalityId)}`,
        );
        return;
      }
      router.replace(
        getPostLoginRoute(
          session.user.role as Role,
          searchParams.get("redirect"),
        ),
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao entrar.");
    } finally {
      setLoading(false);
    }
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
          <label className="block text-sm font-semibold text-slate-700">
            Identificador da instituição{" "}
            <span className="font-normal text-slate-500">
              (necessário somente em endereço local sem domínio institucional)
            </span>
            <input
              value={municipalityId}
              onChange={(event) => setMunicipalityId(event.target.value)}
              placeholder="Ex.: vigia-teste"
              className="mt-1 h-11 w-full border border-slate-300 px-3"
              autoComplete="organization"
            />
          </label>
          {allowDemoRoleSelection && !municipalityId.trim() && (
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
