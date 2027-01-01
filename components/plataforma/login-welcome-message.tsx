export function LoginWelcomeMessage({ userName }: { userName: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 px-4">
      <section
        role="status"
        aria-live="polite"
        className="w-full max-w-xl border border-emerald-200 bg-white p-8 text-center text-emerald-950 shadow-sm"
      >
        <h1 className="text-2xl font-bold">Boas-vindas, {userName}!</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">
          Estamos preparando sua interface.
        </p>
      </section>
    </main>
  );
}
