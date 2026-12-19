import { notFound } from "next/navigation";
import { apiServices } from "@/app/api/services";
import { SanitationPointDetail } from "@/components/gestao/sanitation-point-detail";
import { updateSanitationStatusAction } from "../actions";

export const instant = false;

export default async function SanitationPointPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [{ id }, points] = await Promise.all([
    params,
    apiServices.sanitation(),
  ]);
  const point = points.find((item) => item.id === id);
  if (!point) notFound();

  return (
    <SanitationPointDetail
      point={point}
      updateStatus={updateSanitationStatusAction}
    />
  );
}
