import { inventoryPosition } from "./inventory-math";
import { can, approved, today, type User } from "./config";
import { db, records, getUsers, getWorkspace, notify, transaction } from "./db";
import { getOperations } from "./operations-store";
import { visible } from "./engine";
import { balance } from "./metrics";
import { runReportJob } from "./report-jobs";
export async function sweepReminders(date = today()) {
  const config = await getOperations(),
    workspace = await getWorkspace();
  if (!workspace) return 0;
  const all = await records(),
    users = (await getUsers()).filter((u) => u.active);
  let count = 0;
  async function send(
    user: User,
    key: string,
    title: string,
    body: string,
    module: string,
  ) {
    await transaction(async () => {
      const id = `${date}:${user.id}:${key}`;
      const result = await db()
        .prepare("INSERT OR IGNORE INTO reminder_keys VALUES(?,?)")
        .run(id, new Date().toISOString());
      if (!result.rowsAffected) return;
      await notify(user.id, title, body, module);
      count++;
    });
  }
  for (const user of users) {
    const scoped = all.filter((r) => visible(user, r));
    if (
      config.notifications.lowStock &&
      can(user, "stock", "view") &&
      can(user, "inventory", "view")
    ) {
      let low = 0,
        expired = 0;
      for (const site of scoped.filter((r) => r.module === "sites"))
        for (const item of scoped.filter((r) => r.module === "inventory")) {
          if (
            balance(item.id, site.id, scoped) <= Number(item.data.reorderLevel)
          )
            low++;
          expired += inventoryPosition(
            item,
            site.id,
            scoped,
            config.valuation,
            date,
          ).layers.filter(
            (layer) => layer.expiry && layer.expiry <= date,
          ).length;
        }
      if (low || expired)
        await send(
          user,
          "stock",
          "Materials need attention",
          `${low} site/material balances are at or below reorder levels; ${expired} dated batches have reached expiry. Check Materials analytics before using stock.`,
          "inventory",
        );
    }
    if (config.notifications.overdueReports) {
      if (can(user, "tasks", "view")) {
        const overdue = scoped.filter(
          (r) =>
            r.module === "tasks" &&
            String(r.data.dueDate) < date &&
            !["Completed", "Cancelled"].includes(String(r.data.state)),
        );
        if (overdue.length)
          await send(
            user,
            "tasks",
            "Overdue tasks",
            `${overdue.length} assigned project tasks are overdue.`,
            "tasks",
          );
      }
      if (can(user, "procurement", "view")) {
        const overdue = scoped.filter(
          (r) =>
            r.module === "procurement" &&
            approved(r) &&
            String(r.data.dueDate) < date &&
            r.data.itemId &&
            scoped
              .filter(
                (s) =>
                  s.module === "stock" &&
                  approved(s) &&
                  s.data.purchaseOrderId === r.id,
              )
              .reduce(
                (n, s) => n + Number(s.data.baseQuantity ?? s.data.quantity),
                0,
              ) < Number(r.data.quantity),
        );
        if (overdue.length)
          await send(
            user,
            "deliveries",
            "Purchase deliveries overdue",
            `${overdue.length} approved material orders have outstanding quantities past their expected delivery date.`,
            "procurement",
          );
      }
      if (can(user, "daily-reports", "create")) {
        const yesterday = new Date(Date.parse(`${date}T12:00:00Z`) - 86400000)
            .toISOString()
            .slice(0, 10),
          missing = scoped.filter(
            (r) =>
              r.module === "sites" &&
              r.data.state === "Active" &&
              !scoped.some(
                (x) =>
                  x.module === "daily-reports" &&
                  x.siteId === r.id &&
                  x.data.date === yesterday &&
                  !["Reversed", "Rejected"].includes(x.status),
              ),
          );
        if (missing.length)
          await send(
            user,
            "reports",
            "Daily reports missing",
            `${missing.length} active sites have no report for ${yesterday}. Review site activity and submit required reports.`,
            "daily-reports",
          );
      }
    }
    if (
      config.notifications.equipmentService &&
      can(user, "equipment", "view")
    ) {
      const due = scoped.filter(
        (r) =>
          r.module === "equipment" &&
          r.data.serviceDate &&
          String(r.data.serviceDate) <= date,
      );
      if (due.length)
        await send(
          user,
          "service",
          "Equipment service due",
          `${due.length} equipment items have reached their service date.`,
          "equipment",
        );
    }
    if (
      config.notifications.payrollClose &&
      can(user, "payroll", "create") &&
      Number(date.slice(-2)) >= 25
    )
      await send(
        user,
        "payroll",
        "Payroll period close",
        `Review attendance, effective rates, and approved adjustments before closing the month.`,
        "payroll",
      );
    if (
      config.notifications.projectDates &&
      workspace.endDate <=
        new Date(Date.parse(`${date}T12:00:00Z`) + 7 * 86400000)
          .toISOString()
          .slice(0, 10) &&
      config.projectStatus === "Active"
    )
      await send(
        user,
        "project",
        "Project finish date approaching",
        `The scheduled project finish is ${workspace.endDate}. Review remaining quantities and the closeout checklist.`,
        "sites",
      );
  }
  await db()
    .prepare(
      "UPDATE report_jobs SET status='Queued' WHERE status='Running' AND finishedAt<?",
    )
    .run(new Date(Date.now() - 120000).toISOString());
  for (const job of await db()
    .prepare(
      "SELECT id FROM report_jobs WHERE status='Queued' ORDER BY createdAt LIMIT 3",
    )
    .all())
    await runReportJob(String(job.id));
  await db()
    .prepare("DELETE FROM report_jobs WHERE createdAt<?")
    .run(new Date(Date.now() - 7 * 86400000).toISOString());
  await db()
    .prepare("DELETE FROM reminder_keys WHERE createdAt<?")
    .run(new Date(Date.now() - 30 * 86400000).toISOString());
  await db().prepare("DELETE FROM attempts WHERE reset<?").run(Date.now());
  return count;
}
