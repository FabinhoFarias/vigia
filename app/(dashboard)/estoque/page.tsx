import { InventoryWorkspace } from "@/components/gestao/inventory-workspace";
import { apiServices } from "@/app/api/services";
import { recordStockMovementAction } from "./actions";

export const instant = false;

export default async function InventoryPage() {
  const [stock, movements, consumption] = await Promise.all([
    apiServices.stock(),
    apiServices.stockMovements(),
    apiServices.stockConsumption(),
  ]);
  return (
    <InventoryWorkspace
      apiData={{
        stock: Array.isArray(stock) ? stock : [],
        movements,
        consumption,
      }}
      recordMovement={recordStockMovementAction}
    />
  );
}
