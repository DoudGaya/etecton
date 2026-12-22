import { AppError } from "./auth";
import { expenseCategory } from "./expense-entry";
import { approved, can, type Data, type ERPRecord, type User } from "./config";
import { records, getWorkspace } from "./db";
import { visible } from "./engine";
import { getOperations } from "./operations-store";
import { inventoryPosition, stockQuantity } from "./inventory-math";
import { quantity, completion } from "./metrics";
const sumMoney = (rows: ERPRecord[]) =>
  rows.reduce((n, r) => n + Math.round(Number(r.data.amount || 0) * 100), 0) /
  100;
import { plannedQuantity, plannedCompletion } from "./planning";
export async function operationalInsights(user: User, query: URLSearchParams) {
  const workspace = (await getWorkspace())!,
    config = await getOperations();
  const from = query.get("from") || workspace.startDate,
    to = query.get("to") || new Date().toISOString().slice(0, 10),
    site = query.get("site") || "all";
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(from) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(to) ||
    from > to
  )
    throw new AppError("Choose a valid date range.");
  const all = (await records())
    .filter((r) => visible(user, r))
    .filter(
      (r) =>
        site === "all" ||
        r.siteId === site ||
        r.id === site ||
        ["inventory", "vendors"].includes(r.module),
    );
  const period = (r: ERPRecord) =>
    String(r.data.date || r.createdAt.slice(0, 10)) >= from &&
    String(r.data.date || r.createdAt.slice(0, 10)) <= to;
  const through = (r: ERPRecord) =>
    String(r.data.date || r.createdAt.slice(0, 10)) <= to;
  const expenses = all.filter(
    (r) => r.module === "expenses" && approved(r) && through(r),
  );
  const periodExpenses = expenses.filter(period);
  const orders = all.filter(
    (r) => r.module === "procurement" && approved(r) && through(r),
  );
  const commitments = orders.map((order) => ({
    id: order.id,
    reference: order.reference,
    name: String(order.data.description),
    siteId: order.siteId,
    costCodeId: String(order.data.costCodeId || ""),
    orderValue: Number(order.data.amount),
    invoiced: sumMoney(
      expenses.filter((e) => e.data.purchaseOrderId === order.id),
    ),
    outstanding: Math.max(
      0,
      Number(order.data.amount) -
        sumMoney(expenses.filter((e) => e.data.purchaseOrderId === order.id)),
    ),
  }));
  const budgets = all
    .filter((r) => r.module === "budgets" && approved(r))
    .map((b) => {
      const related = expenses.filter((e) => e.data.costCodeId === b.id),
        actual = sumMoney(related),
        paid = sumMoney(
          related.filter((e) => e.status === "Paid" || !!e.data.advanceId),
        ),
        committed = commitments
          .filter((c) => c.costCodeId === b.id)
          .reduce((n, c) => n + c.outstanding, 0);
      return {
        id: b.id,
        name: String(b.data.name),
        code: String(b.data.code),
        category: expenseCategory(b.data.category),
        budget: Number(b.data.amount),
        actual,
        paid,
        committed,
        remaining: Number(b.data.amount) - actual - committed,
      };
    });
  const categories = Object.entries(
    periodExpenses.reduce(
      (a, r) => {
        const c = expenseCategory(r.data.category);
        a[c] = (a[c] || 0) + Number(r.data.amount);
        return a;
      },
      {} as Record<string, number>,
    ),
  ).map(([name, amount]) => ({ name, amount }));
  const sites = all.filter(
    (r) => r.module === "sites" && (site === "all" || r.id === site),
  );
  const inventory = all
    .filter((r) => r.module === "inventory")
    .flatMap((item) =>
      sites.map((s) => {
        const p = inventoryPosition(item, s.id, all, config.valuation, to),
          last =
            all
              .filter(
                (r) =>
                  r.module === "stock" &&
                  approved(r) &&
                  r.data.itemId === item.id &&
                  (r.siteId === s.id || r.data.destinationId === s.id) &&
                  String(r.data.date) <= to,
              )
              .map((r) => String(r.data.date))
              .sort()
              .at(-1) || "";
        return {
          id: item.id,
          name: String(item.data.name),
          code: String(item.data.code),
          siteId: s.id,
          siteName: String(s.data.name),
          unit: String(item.data.unit),
          reorderLevel: Number(item.data.reorderLevel),
          ...p,
          lastMovement: last,
          low: p.quantity <= Number(item.data.reorderLevel),
          agingDays: p.layers.length
            ? Math.max(
                ...p.layers.map((l) =>
                  Math.max(
                    0,
                    Math.floor(
                      (Date.parse(to) - Date.parse(l.date)) / 86400000,
                    ),
                  ),
                ),
              )
            : 0,
          expiring: p.layers.filter(
            (l) =>
              l.expiry &&
              Date.parse(l.expiry) - Date.parse(to) <= 30 * 86400000,
          ),
        };
      }),
    );
  const usage = all
    .filter((r) => r.module === "norms" && approved(r))
    .map((norm) => {
      const produced = all
          .filter(
            (r) =>
              r.module === "daily-reports" &&
              approved(r) &&
              r.siteId === norm.siteId &&
              period(r),
          )
          .flatMap((r) => (r.data.lines || []) as Data[])
          .filter((l) => l.workItemId === norm.data.workItemId)
          .reduce((n, l) => n + Number(l.quantity), 0),
        moves = all.filter(
          (r) =>
            r.module === "stock" &&
            approved(r) &&
            r.siteId === norm.siteId &&
            r.data.itemId === norm.data.itemId &&
            r.data.workItemId === norm.data.workItemId &&
            String(r.data.consumptionDate || r.data.date) >= from &&
            String(r.data.consumptionDate || r.data.date) <= to &&
            ["Issue", "Return"].includes(String(r.data.type)),
        ),
        consumed = moves.reduce(
          (n, r) => n + (r.data.type === "Return" ? -1 : 1) * stockQuantity(r),
          0,
        ),
        expected = produced * Number(norm.data.quantity),
        variance = consumed - expected,
        variancePercent = expected ? (variance / expected) * 100 : null;
      return {
        id: norm.id,
        name: String(norm.data.name),
        itemId: String(norm.data.itemId),
        workItemId: String(norm.data.workItemId),
        produced,
        norm: Number(norm.data.quantity),
        expected,
        consumed,
        variance,
        variancePercent,
        tolerance: Number(norm.data.tolerance),
        flag:
          variancePercent === null
            ? consumed > 0
            : variancePercent > Number(norm.data.tolerance),
        sourceIds: moves.map((r) => r.id),
      };
    });
  const work = all.filter((r) => r.module === "boq" && r.status === "Approved");
  const selected = work.find((r) => r.id === query.get("workItem")) || work[0];
  const days = Math.max(
      1,
      Math.ceil((Date.parse(to) - Date.parse(from)) / 86400000) + 1,
    ),
    bucket = Math.max(1, Math.ceil(days / 180));
  const production = [];
  if (selected)
    for (let i = 0; i < days; i += bucket) {
      const date = new Date(
          Date.parse(from + "T12:00:00Z") +
            Math.min(days - 1, i + bucket - 1) * 86400000,
        )
          .toISOString()
          .slice(0, 10),
        before = new Date(Date.parse(from + "T12:00:00Z") + (i - 1) * 86400000)
          .toISOString()
          .slice(0, 10),
        actual = quantity(selected.id, all, date),
        planned = plannedQuantity(selected, all, date);
      production.push({
        date,
        actual,
        planned,
        production: actual - quantity(selected.id, all, before),
        remaining: Math.max(0, Number(selected.data.target) - actual),
      });
    }
  const workItems = work.map((item) => {
    const actual = quantity(item.id, all, to),
      opening = quantity(
        item.id,
        all,
        new Date(Date.parse(from + "T12:00:00Z") - 86400000)
          .toISOString()
          .slice(0, 10),
      ),
      cost = sumMoney(expenses.filter((e) => e.data.workItemId === item.id)),
      recent =
        actual -
        quantity(
          item.id,
          all,
          new Date(Date.parse(to + "T12:00:00Z") - 7 * 86400000)
            .toISOString()
            .slice(0, 10),
        ),
      remaining = Math.max(0, Number(item.data.target) - actual);
    return {
      id: item.id,
      name: String(item.data.name),
      unit: String(item.data.unit),
      target: Number(item.data.target),
      opening,
      actual,
      inPeriod: actual - opening,
      planned: plannedQuantity(item, all, to),
      remaining,
      percent: Number(item.data.target)
        ? (actual / Number(item.data.target)) * 100
        : 0,
      linkedCost: cost,
      costPerUnit: actual ? cost / actual : null,
      forecast:
        recent > 0
          ? new Date(
              Date.parse(to + "T12:00:00Z") +
                Math.ceil(remaining / (recent / 7)) * 86400000,
            )
              .toISOString()
              .slice(0, 10)
          : null,
    };
  });
  return {
    scope: {
      from,
      to,
      site,
      valuation: config.valuation,
      company: workspace.company,
      project: workspace.project,
    },
    permissions: {
      finance: can(user, "expenses", "view"),
      inventory: can(user, "inventory", "view"),
      payroll: can(user, "payroll", "view"),
    },
    finance: {
      approved: sumMoney(periodExpenses),
      paid: sumMoney(
        periodExpenses.filter((r) => r.status === "Paid" || !!r.data.advanceId),
      ),
      committed: commitments.reduce((n, c) => n + c.outstanding, 0),
      unallocated: sumMoney(periodExpenses.filter((r) => !r.data.costCodeId)),
      projectActual: sumMoney(expenses),
      budget: can(user, "expenses", "view") ? workspace.budget : 0,
      budgets,
      commitments,
      categories,
    },
    inventory,
    usage,
    progress: {
      completion: completion(all, to),
      planned: plannedCompletion(all, to),
      workItems,
      selectedWorkItem: selected?.id || "",
      production,
      forecastAssumption:
        "Average production over the last 7 calendar days, including zero-production days. Forecast only.",
    },
    tasks: all
      .filter((r) => r.module === "tasks")
      .map((r) => ({
        id: r.id,
        name: String(r.data.name),
        assigneeName: String(r.data.assigneeName || ""),
        dueDate: String(r.data.dueDate),
        state: String(r.data.state),
        overdue: r.data.state !== "Completed" && String(r.data.dueDate) < to,
      })),
    workforce: {
      staff: all.filter(
        (r) =>
          r.module === "staff" && approved(r) && r.data.state !== "Inactive",
      ).length,
      attendance: all.filter(
        (r) => r.module === "attendance" && approved(r) && period(r),
      ).length,
      overtime: all
        .filter((r) => r.module === "attendance" && approved(r) && period(r))
        .reduce((n, r) => n + Number(r.data.overtime || 0), 0),
      payroll: all
        .filter(
          (r) =>
            r.module === "payroll" &&
            approved(r) &&
            String(r.data.endDate) >= from &&
            String(r.data.startDate) <= to,
        )
        .reduce((n, r) => n + Number(r.data.total || 0), 0),
    },
  };
}
export type Insights = Awaited<ReturnType<typeof operationalInsights>>;
