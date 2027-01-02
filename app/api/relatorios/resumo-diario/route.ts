import { NextResponse } from "next/server";
import { ApiServerFetchError } from "@/app/api/client";
import { apiResponseHeaders } from "@/app/api/bff-client";
import { apiServices } from "@/app/api/services";

const allowedParameters = ["data", "cicloId", "aceId"] as const;

/** Adaptador BFF: mantém a chamada do relatório no servidor e a sessão HttpOnly. */
export async function GET(request: Request) {
  const source = new URL(request.url).searchParams;
  const query = new URLSearchParams();
  for (const parameter of allowedParameters) {
    const value = source.get(parameter);
    if (value) query.set(parameter, value);
  }

  try {
    const report = await apiServices.dailyReport(query.toString());
    return NextResponse.json(report, {
      headers: apiResponseHeaders(request),
    });
  } catch (error) {
    const status =
      error instanceof ApiServerFetchError
        ? error.status
        : error instanceof Error && error.message.includes("Sessão")
          ? 401
          : 503;
    const apiRequestId =
      error instanceof ApiServerFetchError ? error.apiRequestId : undefined;
    const requestId =
      error instanceof ApiServerFetchError ? error.requestId : undefined;
    const code =
      error instanceof ApiServerFetchError && error.diagnosticCode
        ? error.diagnosticCode
        : "DAILY_REPORT_UNAVAILABLE";
    return NextResponse.json(
      {
        error: {
          code,
          message: "Não foi possível carregar o relatório agora.",
          ...(apiRequestId ? { request_id: apiRequestId } : {}),
        },
      },
      {
        status,
        headers: apiResponseHeaders(
          request,
          undefined,
          apiRequestId ?? requestId,
        ),
      },
    );
  }
}
