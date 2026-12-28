type LoginInput = {
  email: string;
  password: string;
  role?: string;
  municipalityId?: string;
};

async function post<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(body),
  });
  const payload = (await response.json().catch(() => ({}))) as {
    data?: T;
    error?: string | { message?: unknown; code?: unknown };
  };
  if (!response.ok) {
    const apiError = payload.error;
    const errorMessage =
      typeof apiError === "string"
        ? apiError
        : apiError && typeof apiError.message === "string"
          ? apiError.message
          : null;
    throw new Error(errorMessage ?? "Não foi possível concluir a solicitação.");
  }
  return payload.data as T;
}

/** Funções same-origin do BFF web; o token de sessão não é exposto ao JavaScript. */
export const browserApi = {
  login: (input: LoginInput) =>
    post<{
      user: {
        id: string;
        role: string;
        municipalityId: string;
        mustChangePassword?: boolean;
      };
    }>("/api/auth/login", input),
  changeFirstAccessPassword: (input: {
    municipalityId: string;
    currentPassword: string;
    newPassword: string;
  }) =>
    post<{ user: { id: string; role: string } }>(
      "/api/auth/first-access-password",
      input,
    ),
  switchRole: (role: string) =>
    post<{ user: { id: string } }>("/api/auth/switch-role", { role }),
  logout: () => post<void>("/api/auth/logout", {}),
};
