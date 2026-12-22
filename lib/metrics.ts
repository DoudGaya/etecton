import { stockQuantity } from "./inventory-math";
import { approved, type Data, type ERPRecord } from "./config";
export function quantity(id: string, all: ERPRecord[], cutoff = "9999-12-31") {
  return all
    .filter(
      (r) =>
        r.module === "daily-reports" &&
        approved(r) &&
        String(r.data.date) <= cutoff,
    )
    .reduce(
      (n, r) =>
        n +
        ((r.data.lines || []) as Data[])
          .filter((l) => l.workItemId === id)
          .reduce((s, l) => s + Number(l.quantity), 0),
      0,
    );
}
export function balance(id: string, site: string, all: ERPRecord[]) {
  return all
    .filter((r) => r.module === "stock" && approved(r) && r.data.itemId === id)
    .reduce((sum, r) => {
      const q = stockQuantity(r);
      if (r.siteId === site)
        sum += ["Receipt", "Return", "Adjustment in"].includes(
          String(r.data.type),
        )
          ? q
          : -q;
      if (r.data.type === "Transfer" && r.data.destinationId === site) sum += q;
      return sum;
    }, 0);
}
export function completion(all: ERPRecord[], cutoff = "9999-12-31") {
  const boq = all.filter((r) => r.module === "boq" && r.status === "Approved");
  const total = boq.reduce(
    (n, r) => n + Number(r.data.target) * Number(r.data.rate),
    0,
  );
  return total
    ? (boq.reduce(
        (n, r) => n + quantity(r.id, all, cutoff) * Number(r.data.rate),
        0,
      ) /
        total) *
        100
    : 0;
}
export function spend(all: ERPRecord[], paid = false) {
  return (
    all
      .filter(
        (r) =>
          r.module === "expenses" && (paid ? r.status === "Paid" : approved(r)),
      )
      .reduce((n, r) => n + Math.round(Number(r.data.amount) * 100), 0) / 100
  );
}
export const displayDate = (value: unknown) =>
  value
    ? new Intl.DateTimeFormat("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        timeZone: "Africa/Lagos",
      }).format(new Date(String(value)))
    : "—";
