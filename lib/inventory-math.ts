import { approved, type ERPRecord } from "./config";
export const stockQuantity = (record: ERPRecord) =>
  Number(record.data.baseQuantity ?? record.data.quantity ?? 0);
export interface StockLayer {
  quantity: number;
  unitCost: number;
  date: string;
  batch: string;
  expiry: string;
  reference: string;
}
export interface InventoryPosition {
  quantity: number;
  value: number;
  averageCost: number;
  layers: StockLayer[];
  received: number;
  issued: number;
  returned: number;
  transferredIn: number;
  transferredOut: number;
}
export function inventoryPosition(
  item: ERPRecord,
  siteId: string,
  all: ERPRecord[],
  method = "Standard",
  cutoff = "9999-12-31",
  storeId = "",
): InventoryPosition {
  const layers: StockLayer[] = [];
  let quantity = 0,
    value = 0,
    received = 0,
    issued = 0,
    returned = 0,
    transferredIn = 0,
    transferredOut = 0;
  const movements = all
    .filter(
      (r) =>
        r.module === "stock" &&
        approved(r) &&
        r.data.itemId === item.id &&
        String(r.data.date) <= cutoff &&
        ((r.siteId === siteId && (!storeId || r.data.storeId === storeId)) ||
          (r.data.destinationId === siteId &&
            (!storeId || r.data.destinationStoreId === storeId))),
    )
    .sort(
      (a, b) =>
        String(a.data.date).localeCompare(String(b.data.date)) ||
        a.createdAt.localeCompare(b.createdAt) ||
        a.id.localeCompare(b.id),
    );
  for (const r of movements) {
    if (
      !storeId &&
      r.data.type === "Transfer" &&
      r.siteId === siteId &&
      r.data.destinationId === siteId
    )
      continue;
    const q = stockQuantity(r),
      inbound =
        r.siteId !== siteId ||
        (!!storeId &&
          r.data.destinationStoreId === storeId &&
          r.data.storeId !== storeId) ||
        ["Receipt", "Return", "Adjustment in"].includes(String(r.data.type));
    if (inbound) {
      const cost = Number(
        r.data.approvedUnitCost ?? r.data.unitCost ?? item.data.cost ?? 0,
      );
      quantity += q;
      value += q * cost;
      layers.push({
        quantity: q,
        unitCost: cost,
        date: String(r.data.date),
        batch: String(r.data.batch || ""),
        expiry: String(r.data.expiryDate || ""),
        reference: r.reference,
      });
      if (r.siteId !== siteId) transferredIn += q;
      else if (r.data.type === "Return") returned += q;
      else received += q;
    } else {
      const average = quantity > 0 ? value / quantity : 0;
      let remaining = q,
        fifoCost = 0;
      for (const layer of layers) {
        const take = Math.min(layer.quantity, remaining);
        layer.quantity -= take;
        fifoCost += take * layer.unitCost;
        remaining -= take;
        if (remaining <= 0.0000001) break;
      }
      value -= method === "FIFO" ? fifoCost : average * q;
      quantity -= q;
      if (r.data.type === "Transfer") transferredOut += q;
      else issued += q;
    }
  }
  quantity = Math.round(quantity * 1e6) / 1e6;
  value = Math.max(
    0,
    method === "Standard" ? quantity * Number(item.data.cost || 0) : value,
  );
  return {
    quantity,
    value: Math.round(value * 100) / 100,
    averageCost: quantity > 0 ? value / quantity : Number(item.data.cost || 0),
    layers: layers.filter((l) => l.quantity > 0.000001),
    received,
    issued,
    returned,
    transferredIn,
    transferredOut,
  };
}
export function issueValue(
  item: ERPRecord,
  siteId: string,
  all: ERPRecord[],
  quantity: number,
  method: string,
  storeId = "",
) {
  const p = inventoryPosition(item, siteId, all, method, "9999-12-31", storeId);
  if (method !== "FIFO")
    return Math.round(quantity * p.averageCost * 100) / 100;
  let remaining = quantity,
    cost = 0;
  for (const layer of p.layers) {
    const take = Math.min(remaining, layer.quantity);
    cost += take * layer.unitCost;
    remaining -= take;
    if (remaining <= 0) break;
  }
  return Math.round(cost * 100) / 100;
}
