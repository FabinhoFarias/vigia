"use client";

import { useRouter } from "next/navigation";

export default function DashboardError({
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const router = useRouter();
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 px-4">
      <section className="max-w-md border border-slate-200 bg-white p-8 text-center">
        <h1 className="text-xl font-bold text-slate-950">
          Não foi possível carregar esta página
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Sua sessão pode continuar ativa. Tente carregar os dados novamente.
        </p>
        <button
          type="button"
          onClick={retry}
          className="mt-5 bg-emerald-800 px-4 py-2 font-semibold text-white"
        >
          Tentar novamente
        </button>
        <button
          type="button"
          onClick={() => router.push("/login")}
          className="ml-3 mt-5 border border-slate-300 px-4 py-2 font-semibold text-slate-700"
        >
          Abrir login
        </button>
      </section>
    </main>
  );
}
