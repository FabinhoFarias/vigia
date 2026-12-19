import { SanitationWorkspace } from "@/components/gestao/sanitation-workspace";
import { apiServices } from "@/app/api/services";
import { createSanitationOccurrenceAction } from "./actions";

export const instant = false;
export default async function SanitationPage() {
  const [data, territories] = await Promise.all([
    apiServices.sanitation(),
    apiServices.territories(),
  ]);
  return (
    <SanitationWorkspace
      apiData={Array.isArray(data) ? data : []}
      territories={
        territories as Array<{ id: string; nome?: string; name?: string }>
      }
      createOccurrence={createSanitationOccurrenceAction}
    />
  );
}
