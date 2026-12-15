import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { apiServerFetch } from "@/app/api/client";

export async function POST() {
  try {
    const result = await apiServerFetch<{ municipalityId: string }>(
      "/v1/cache/invalidate",
      { method: "POST", cache: "no-store" },
    );
    revalidateTag(`vigia:${result.municipalityId}`, { expire: 0 });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json(
      { error: "Não foi possível atualizar os dados." },
      { status: 401 },
    );
  }
}
