import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { ApiServerFetchError, apiServerFetch } from "@/app/api/client";
import {
  apiResponseHeaders,
  normalizeApiErrorPayload,
} from "@/app/api/bff-client";

export async function POST(request: Request) {
  try {
    const result = await apiServerFetch<{ municipalityId: string }>(
      "/v1/cache/invalidate",
      { method: "POST", cache: "no-store" },
    );
    revalidateTag(`vigia:${result.municipalityId}`, { expire: 0 });
    return NextResponse.json(
      { success: true },
      { headers: apiResponseHeaders(request) },
    );
  } catch (error) {
    const status = error instanceof ApiServerFetchError ? error.status : 503;
    const apiRequestId =
      error instanceof ApiServerFetchError ? error.apiRequestId : undefined;
    const body = normalizeApiErrorPayload(
      {
        error: {
          code:
            error instanceof ApiServerFetchError
              ? error.diagnosticCode
              : undefined,
          message: error instanceof Error ? error.message : undefined,
          request_id: apiRequestId,
        },
      },
      status,
      apiRequestId,
    );
    return NextResponse.json(body, {
      status,
      headers: apiResponseHeaders(request, undefined, apiRequestId),
    });
  }
}
