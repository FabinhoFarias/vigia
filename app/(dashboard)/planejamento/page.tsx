import { redirect } from "next/navigation";

export default async function LegacyPlanningRedirect({
  searchParams,
}: {
  searchParams: Promise<{ ciclo?: string; ano?: string }>;
}) {
  const params = await searchParams;
  const query = new URLSearchParams();
  if (params.ano) query.set("ano", params.ano);
  if (params.ciclo) query.set("ciclo", params.ciclo);
  redirect(`/atividades-do-ciclo${query.size ? `?${query.toString()}` : ""}`);
}
