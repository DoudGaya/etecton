import { approved, type ERPRecord } from "./config";
export function plannedQuantity(
  item: ERPRecord,
  all: ERPRecord[],
  cutoff: string,
) {
  const targets = all.filter(
    (r) =>
      r.module === "targets" && approved(r) && r.data.workItemId === item.id,
  );
  if (targets.length)
    return targets
      .filter((r) => String(r.data.date) <= cutoff)
      .reduce((n, r) => n + Number(r.data.quantity), 0);
  const duration = Math.max(
    86400000,
    Date.parse(String(item.data.endDate)) -
      Date.parse(String(item.data.startDate)),
  );
  return (
    Number(item.data.target) *
    Math.max(
      0,
      Math.min(
        1,
        (Date.parse(cutoff) - Date.parse(String(item.data.startDate))) /
          duration,
      ),
    )
  );
}
export function plannedCompletion(all: ERPRecord[], cutoff: string) {
  const items = all.filter(
      (r) => r.module === "boq" && r.status === "Approved",
    ),
    value = items.reduce(
      (n, r) => n + Number(r.data.target) * Number(r.data.rate),
      0,
    );
  return value
    ? (items.reduce(
        (n, r) => n + plannedQuantity(r, all, cutoff) * Number(r.data.rate),
        0,
      ) /
        value) *
        100
    : 0;
}
