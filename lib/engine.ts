import { simpleInput } from "./simple-input";
import { z } from "zod";
import { randomBytes } from "node:crypto";
import {
  modules,
  moduleKeys,
  can,
  salaryAccess,
  scopeAllows,
  approved,
  type Data,
  type ERPRecord,
  type ModuleKey,
  type User,
  type Snapshot,
} from "./config";
import {
  db,
  records,
  record,
  insertRecord,
  writeRecord,
  transaction,
  audit,
  getUsers,
  getWorkspace,
  getAudit,
  notify,
  insertRecordsBatch,
} from "./db";
import { AppError } from "./auth";
import { getOperations } from "./operations-store";
import { buildApprovalPlan, applyApproval } from "./workflows";
import { canReviewNow } from "./approval-shared";
import { stockQuantity } from "./inventory-math";
import {
  assertProjectOpen,
  prepareRecord,
  validateOperationalApproval,
  finalizeOperationalApproval,
  reverseOperationalEffects,
} from "./record-rules";
const immutable = (r: ERPRecord) =>
  ["Approved", "Paid", "Reversed", "Archived"].includes(r.status);
export function visible(user: User, r: ERPRecord) {
  if (!can(user, r.module, "view")) return false;
  if (
    r.module === "tasks" &&
    !["Admin", "Project manager", "Director"].includes(user.role) &&
    r.data.assignedTo !== user.id
  )
    return false;
  if (
    r.module === "stock" &&
    r.data.type === "Transfer" &&
    approved(r) &&
    user.sites.length
  )
    return (
      scopeAllows(user, r.siteId) ||
      scopeAllows(user, String(r.data.destinationId))
    );
  if (r.module === "sites")
    return user.sites.length === 0 || user.sites.includes(r.id);
  if (r.siteId && !scopeAllows(user, r.siteId)) return false;
  if (
    user.sites.length &&
    r.siteId === null &&
    !["inventory", "documents", "vendors"].includes(r.module)
  )
    return false;
  if (
    r.module === "stock" &&
    r.data.type === "Transfer" &&
    !scopeAllows(user, String(r.data.destinationId))
  )
    return false;
  if (
    user.role === "Viewer" &&
    (!approved(r) || (r.module === "documents" && r.data.shared !== "Shared"))
  )
    return false;
  return true;
}
export function sanitize(user: User, r: ERPRecord): ERPRecord {
  const data = { ...r.data };
  if (r.module === "stock" && r.data.type === "Transfer" && user.sites.length) {
    if (!scopeAllows(user, r.siteId))
      return {
        ...r,
        siteId: String(data.destinationId),
        data: {
          itemId: data.itemId,
          type: "Receipt",
          quantity: stockQuantity(r),
          baseQuantity: stockQuantity(r),
          baseUnit: data.baseUnit,
          approvedUnitCost: data.approvedUnitCost,
          storeId: data.destinationStoreId,
          batch: data.batch,
          expiryDate: data.expiryDate,
          date: data.date,
          description: "Approved inbound transfer",
          transferReference: r.reference,
        },
        createdBy: "Restricted",
      };
    if (!scopeAllows(user, String(data.destinationId))) {
      delete data.destinationId;
      data.description = "Approved outbound transfer";
    }
  }
  if (r.module === "staff" && !salaryAccess(user)) {
    for (const k of [
      "rate",
      "rates",
      "payBasis",
      "emergencyContact",
      "email",
      "phone",
    ])
      delete data[k];
  }
  delete data.qrToken;
  return { ...r, data };
}
export async function getSnapshot(user: User): Promise<Snapshot> {
  const ws = await getWorkspace();
  if (!ws) throw new AppError("Set up your workspace first.", 409);
  return {
    user,
    workspace: ws,
    records: (await records())
      .filter((r) => visible(user, r))
      .map((r) => sanitize(user, r)),
    users: user.role === "Admin" ? await getUsers() : [],
    members: (await getUsers())
      .filter((u) => u.active)
      .map(({ id, name, role }) => ({ id, name, role })),
    audit: user.role === "Admin" ? await getAudit() : [],
    notifications: (await db()
      .prepare(
        "SELECT id,title,body,module,read,createdAt FROM notifications WHERE userId=? ORDER BY createdAt DESC LIMIT 60",
      )
      .all(user.id)) as unknown as Snapshot["notifications"],
  };
}
export async function stockBalance(
  itemId: string,
  siteId: string,
  all?: ERPRecord[],
) {
  all ??= await records();
  return all
    .filter(
      (r) => r.module === "stock" && approved(r) && r.data.itemId === itemId,
    )
    .reduce((sum, r) => {
      const q = stockQuantity(r);
      if (r.siteId === siteId)
        sum += ["Receipt", "Return", "Adjustment in"].includes(
          String(r.data.type),
        )
          ? q
          : -q;
      if (r.data.type === "Transfer" && r.data.destinationId === siteId)
        sum += q;
      return sum;
    }, 0);
}
export async function quantities(
  boqId: string,
  all: ERPRecord[] | undefined = undefined,
  cutoff = "9999-12-31",
) {
  all ??= await records();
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
          .filter((l) => l.workItemId === boqId)
          .reduce((s, l) => s + Number(l.quantity), 0),
      0,
    );
}
function validate(
  module: ModuleKey,
  input: Data,
  previous?: ERPRecord,
  workspace?: Parameters<typeof simpleInput>[2],
): Data {
  input = simpleInput(module, input, workspace, previous);
  const shape: Record<string, z.ZodType> = {};
  for (const f of modules[module].fields) {
    let schema: z.ZodType;
    if (f.type === "number") {
      schema = z.coerce
        .number()
        .finite()
        .min(f.min ?? 0)
        .max(1e12);
      if (["amount", "rate", "cost", "dailyRate", "unitCost"].includes(f.key))
        schema = (schema as z.ZodNumber).refine(
          (value) => Math.abs(value * 100 - Math.round(value * 100)) < 0.00001,
          "Use at most two decimal places for money",
        );
    } else {
      let string = z
        .string()
        .trim()
        .max(f.type === "textarea" ? 5000 : 500);
      if (f.required) string = string.min(1, `${f.label} is required`);
      schema =
        f.type === "select" &&
        f.options &&
        !(
          f.key === "category" &&
          ["expenses", "budgets", "procurement", "requests"].includes(module)
        )
          ? z.enum(f.options as [string, ...string[]])
          : string;
      if (f.type === "date")
        schema = z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date")
          .refine(
            (s) =>
              !Number.isNaN(Date.parse(s)) &&
              new Date(s).toISOString().slice(0, 10) === s,
            "Use a valid date",
          );
      if (f.type === "email") schema = z.email();
      if (f.type === "time")
        schema = z
          .string()
          .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a valid time");
    }
    shape[f.key] = f.required
      ? schema
      : z.preprocess(
          (value) => (value === "" || value === null ? undefined : value),
          schema.optional(),
        );
  }
  if (module === "daily-reports")
    shape.lines = z
      .array(
        z.object({
          workItemId: z.string().min(1),
          quantity: z.coerce.number().positive().max(1e9),
          section: z.string().max(200).optional().default(""),
        }),
      )
      .min(1, "Add at least one work item")
      .max(50);
  if (module === "inventory")
    shape.conversions = z
      .array(
        z.object({
          unit: z.string().trim().min(1).max(30),
          factor: z.coerce.number().positive().max(1e9),
        }),
      )
      .max(20)
      .optional();
  const result = z.object(shape).safeParse(input);
  if (!result.success)
    throw new AppError(
      result.error.issues
        .map((e) => `${e.path.join(".")}: ${e.message}`)
        .slice(0, 3)
        .join(". "),
    );
  const d = result.data as Data;
  if (d.startDate && d.endDate && String(d.startDate) > String(d.endDate))
    throw new AppError("The end date must follow the start date.");
  return d;
}
async function relation(
  user: User,
  id: unknown,
  module: ModuleKey,
  siteId?: string | null,
) {
  const r = await record(String(id));
  if (!r || r.module !== module || !visible(user, r))
    throw new AppError(`Select an accessible ${modules[module].singular}.`);
  if (siteId && r.siteId && r.siteId !== siteId)
    throw new AppError(
      `The ${modules[module].singular} belongs to another site.`,
    );
  return r;
}
async function references(
  user: User,
  module: ModuleKey,
  d: Data,
  siteId: string | null,
  id?: string,
) {
  const all = await records();
  if (
    ["expenses", "budgets", "procurement", "requests"].includes(module) &&
    d.category
  ) {
    const valid = [
      ...(modules.expenses.fields.find((f) => f.key === "category")?.options ||
        []),
      ...(await getOperations()).customCategories,
    ];
    if (!valid.includes(String(d.category)))
      throw new AppError("Choose a configured cost category.");
  }
  if (
    module !== "sites" &&
    module !== "inventory" &&
    module !== "vendors" &&
    module !== "documents"
  ) {
    if (!siteId) throw new AppError("Choose a site for this record.");
    await relation(user, siteId, "sites");
    if (!scopeAllows(user, siteId))
      throw new AppError("You do not have access to this site.", 403);
  }
  if (module === "documents" && siteId) {
    await relation(user, siteId, "sites");
    if (!scopeAllows(user, siteId))
      throw new AppError("This site is outside your access.", 403);
  }
  if (module === "documents" && !siteId && user.sites.length)
    throw new AppError("Select a site within your access.");
  for (const [key, target] of [
    ["staffId", "staff"],
    ["itemId", "inventory"],
    ["workItemId", "boq"],
    ["advanceId", "advances"],
    ["costCodeId", "budgets"],
    ["purchaseOrderId", "procurement"],
    ["equipmentId", "equipment"],
    ["storeId", "stores"],
    ["destinationStoreId", "stores"],
    ["dailyReportId", "daily-reports"],
    ["supersedesId", "documents"],
    ["requestId", "requests"],
  ] as [string, ModuleKey][]) {
    if (
      module === "resource-transfers" &&
      ((key === "staffId" && d.type === "Equipment") ||
        (key === "equipmentId" && d.type === "Staff"))
    )
      continue;
    if (
      module === "stock" &&
      key === "destinationStoreId" &&
      d.type !== "Transfer"
    )
      continue;
    if (d[key])
      await relation(
        user,
        d[key],
        target,
        key === "itemId"
          ? undefined
          : key === "destinationStoreId"
            ? String(d.destinationId)
            : siteId,
      );
  }
  if (d.advanceId) {
    const a = (await record(String(d.advanceId)))!;
    if (a.status !== "Paid")
      throw new AppError("Only a paid advance can be retired.");
  }
  if (d.costCodeId) {
    const budget = (await record(String(d.costCodeId)))!;
    if (!approved(budget) || budget.data.category !== d.category)
      throw new AppError("Choose an approved cost code in the same category.");
  }
  if (d.purchaseOrderId) {
    const order = (await record(String(d.purchaseOrderId)))!;
    if (!approved(order))
      throw new AppError("Only approved purchase orders can be linked.");
    if (
      module === "stock" &&
      (d.type !== "Receipt" || order.data.itemId !== d.itemId)
    )
      throw new AppError(
        "A purchase order receipt must match its ordered material.",
      );
  }
  if (module === "stock" && d.type === "Transfer") {
    if (
      !d.destinationId ||
      (d.destinationId === siteId &&
        (!d.storeId ||
          !d.destinationStoreId ||
          d.storeId === d.destinationStoreId))
    )
      throw new AppError("Select a different site or destination store.");
    await relation(user, d.destinationId, "sites");
    if (!scopeAllows(user, String(d.destinationId)))
      throw new AppError("You need access to both transfer sites.", 403);
  }
  if (d.requestId && !approved((await record(String(d.requestId)))!))
    throw new AppError("Only an approved purchase request can be ordered.");
  if (d.replacesId) {
    const source = await record(String(d.replacesId));
    if (
      !source ||
      source.module !== module ||
      source.siteId !== siteId ||
      source.status !== "Reversed"
    )
      throw new AppError(
        "Corrections must link to a reversed record in the same module and site.",
      );
  }
  if (module === "attendance") {
    const staff = (await record(String(d.staffId)))!;
    if (!approved(staff))
      throw new AppError(
        "The staff profile must be approved before attendance is recorded.",
      );
    if (staff.data.state === "Inactive")
      throw new AppError("This staff member is inactive.");
    if (
      ["Absent", "Leave", "Rest day"].includes(String(d.state)) &&
      (Number(d.hours) > 0 || Number(d.overtime) > 0)
    )
      throw new AppError(
        "Non-working attendance cannot contain worked or overtime hours.",
      );
    if (
      Number(d.hours) > 24 ||
      Number(d.overtime) > 24 ||
      Number(d.hours) + Number(d.overtime) > 24
    )
      throw new AppError("Total hours cannot exceed 24.");
    if (
      all.some(
        (r) =>
          r.id !== id &&
          r.module === module &&
          r.data.staffId === d.staffId &&
          r.data.date === d.date &&
          !["Rejected", "Reversed"].includes(r.status),
      )
    )
      throw new AppError(
        "Attendance already exists for this staff member and date.",
      );
  }
  if (module === "daily-reports") {
    if (
      all.some(
        (r) =>
          r.id !== id &&
          r.module === module &&
          r.siteId === siteId &&
          r.data.date === d.date &&
          r.data.shift === d.shift &&
          !["Rejected", "Reversed"].includes(r.status),
      )
    )
      throw new AppError(
        "A report already exists for this site, date, and shift.",
      );
    const seen = new Set<string>();
    for (const line of d.lines as Data[]) {
      const b = await relation(user, line.workItemId, "boq", siteId);
      if (!approved(b))
        throw new AppError("Progress requires an approved BOQ baseline.");
      const key = `${b.id}:${line.section}`;
      if (seen.has(key))
        throw new AppError("Duplicate work item and section in this report.");
      seen.add(key);
      const duplicate = all.some(
        (r) =>
          r.id !== id &&
          r.module === "daily-reports" &&
          r.siteId === siteId &&
          r.data.date === d.date &&
          !["Rejected", "Reversed"].includes(r.status) &&
          ((r.data.lines || []) as Data[]).some(
            (l) =>
              l.workItemId === line.workItemId && l.section === line.section,
          ),
      );
      if (duplicate && !d.overrideReason)
        throw new AppError(
          "This work item and section are already reported today. Enter an exception reason.",
        );
    }
  }
  if (
    ["boq", "inventory", "equipment", "staff", "vendors", "budgets"].includes(
      module,
    )
  ) {
    const key = module === "staff" ? "staffNumber" : "code";
    if (
      d[key] &&
      all.some(
        (r) =>
          r.id !== id &&
          r.data.revisionOf !== id &&
          r.module === module &&
          String(r.data[key]).toLowerCase() === String(d[key]).toLowerCase(),
      )
    )
      throw new AppError(`${key} is already in use.`);
  }
}
function financialValue(d: Data) {
  return Number(d.amount || d.total || 0);
}
async function assertApproval(user: User, r: ERPRecord) {
  const ws = (await getWorkspace())!;
  if (r.createdBy === user.id && !ws.allowSelfApproval)
    throw new AppError(
      "A different person must approve this record. Self-approval is disabled.",
      403,
    );
  if (ws.requireMfa && !user.mfa)
    throw new AppError(
      "Enable two-factor authentication before approving records.",
      403,
    );
  const amount = financialValue(r.data);
  const limit =
    user.approvalLimit ||
    (["Admin", "Director"].includes(user.role)
      ? Number.MAX_SAFE_INTEGER
      : ws.approvalThreshold);
  if (amount > limit)
    throw new AppError(
      "This amount exceeds your approval limit. A director or administrator must review it.",
      403,
    );
}
async function validateApproval(user: User, r: ERPRecord) {
  const all = await records();
  await validateOperationalApproval(user, r);
  if (r.module === "stock") {
    const q = stockQuantity(r);
    if (
      !["Receipt", "Return", "Adjustment in"].includes(String(r.data.type)) &&
      (await stockBalance(String(r.data.itemId), r.siteId!, all)) < q
    )
      throw new AppError(
        "Insufficient stock at this site. Negative stock is blocked.",
      );
    if (r.data.purchaseOrderId) {
      const order = (await record(String(r.data.purchaseOrderId)))!;
      const received = all
        .filter(
          (x) =>
            x.module === "stock" &&
            approved(x) &&
            x.data.type === "Receipt" &&
            x.data.purchaseOrderId === order.id,
        )
        .reduce((n, x) => n + stockQuantity(x), 0);
      if (received + q > Number(order.data.quantity))
        throw new AppError(
          "This receipt exceeds the outstanding purchase order quantity.",
        );
    }
  }
  if (r.module === "daily-reports") {
    const ws = (await getWorkspace())!;
    if (
      (String(r.data.date) < ws.startDate ||
        String(r.data.date) > ws.endDate) &&
      !r.data.overrideReason
    )
      throw new AppError(
        "The report date is outside the project schedule. Add an exception reason.",
      );
    const additions = new Map<string, number>();
    for (const line of r.data.lines as Data[])
      additions.set(
        String(line.workItemId),
        (additions.get(String(line.workItemId)) || 0) + Number(line.quantity),
      );
    for (const [workItemId, addedQuantity] of additions) {
      const b = await record(workItemId);
      if (!b || !approved(b))
        throw new AppError("A referenced BOQ item is not approved.");
      if (
        (await quantities(b.id, all)) + addedQuantity > Number(b.data.target) &&
        !r.data.overrideReason
      )
        throw new AppError(
          "Quantity exceeds the approved BOQ target. Return the report for an exception reason.",
        );
    }
  }
  if (["boq", "budgets", "staff"].includes(r.module) && r.data.revisionOf) {
    const old = await record(String(r.data.revisionOf));
    if (!old || old.status !== "Approved" || old.version !== r.data.baseVersion)
      throw new AppError(
        "The baseline has changed since this revision was requested. Create a fresh revision.",
        409,
      );
    if (Number(r.data.target) < (await quantities(old.id)) && !r.data.reason)
      throw new AppError(
        "A baseline below completed quantity requires a reason.",
      );
  }
  if (r.module === "expenses" && r.data.advanceId) {
    const advance = await record(String(r.data.advanceId));
    const retired = all
      .filter(
        (x) =>
          x.id !== r.id &&
          ["expenses", "payroll-adjustments"].includes(x.module) &&
          approved(x) &&
          x.data.advanceId === r.data.advanceId,
      )
      .reduce((n, x) => n + Math.round(Number(x.data.amount) * 100), 0);
    if (
      !advance ||
      advance.status !== "Paid" ||
      retired + Math.round(Number(r.data.amount) * 100) >
        Math.round(Number(advance.data.amount) * 100)
    )
      throw new AppError(
        "Retirement exceeds the paid advance's outstanding balance.",
      );
  }
  if (r.module === "payroll") {
    const fresh = await calculatePayroll(user, r.siteId!, r.data);
    if (JSON.stringify(fresh.lines) !== JSON.stringify(r.data.lines))
      throw new AppError(
        "Payroll inputs changed. Return this run and recalculate before approval.",
        409,
      );
  }
}
export async function calculatePayroll(
  user: User,
  siteId: string,
  d: Data,
): Promise<Data> {
  const all = await records();
  const config = await getOperations();
  const rules = config.payroll;
  const warnings: string[] = [];
  const staff = all.filter(
    (r) =>
      r.module === "staff" &&
      approved(r) &&
      (r.siteId === siteId ||
        all.some(
          (a) =>
            a.module === "attendance" &&
            a.siteId === siteId &&
            a.data.staffId === r.id &&
            String(a.data.date) >= String(d.startDate) &&
            String(a.data.date) <= String(d.endDate),
        )),
  );
  const start = String(d.startDate),
    end = String(d.endDate);
  if (!start || !end || start > end)
    throw new AppError("Choose a valid payroll period.");
  const lines: Data[] = [];
  for (const person of staff) {
    const attendance = all.filter(
      (r) =>
        r.module === "attendance" &&
        r.siteId === siteId &&
        r.data.staffId === person.id &&
        String(r.data.date) >= start &&
        String(r.data.date) <= end &&
        approved(r),
    );
    const approvedAdjustments = all.filter(
      (a) =>
        a.module === "payroll-adjustments" &&
        approved(a) &&
        a.siteId === siteId &&
        a.data.staffId === person.id &&
        String(a.data.date) >= start &&
        String(a.data.date) <= end,
    );
    if (
      approvedAdjustments.some((a) =>
        all.some(
          (p) =>
            p.module === "payroll" &&
            approved(p) &&
            ((p.data.lines || []) as Data[]).some((l) =>
              ((l.adjustmentIds || []) as string[]).includes(a.id),
            ),
        ),
      )
    )
      throw new AppError(
        `An adjustment for ${person.data.name} is already in approved payroll.`,
      );
    const missing: string[] = [];
    for (
      let timestamp = Date.parse(start + "T12:00:00Z");
      timestamp <= Math.min(Date.parse(end + "T12:00:00Z"), Date.now());
      timestamp += 86400000
    ) {
      const date = new Date(timestamp),
        key = date.toISOString().slice(0, 10);
      if (
        rules.workWeek.includes(date.getUTCDay()) &&
        key >= String(person.data.startDate) &&
        (!person.data.endDate || key <= String(person.data.endDate)) &&
        !attendance.some((a) => a.data.date === key)
      )
        missing.push(key);
    }
    if (missing.length)
      warnings.push(
        `${person.data.name}: ${missing.length} scheduled day(s) lack approved attendance (${missing.slice(0, 5).join(", ")}).`,
      );
    if (!attendance.length && !approvedAdjustments.length) continue;
    const used = all.some(
      (r) =>
        r.module === "payroll" &&
        approved(r) &&
        ((r.data.lines || []) as Data[]).some(
          (l) =>
            l.staffId === person.id &&
            ((l.attendanceIds || []) as string[]).some((id) =>
              attendance.some((a) => a.id === id),
            ),
        ),
    );
    if (used)
      throw new AppError(
        `Attendance for ${person.data.name} is already included in approved payroll.`,
      );
    let base = 0,
      overtimePay = 0,
      days = 0;
    const rates = (person.data.rates || []) as Data[];
    for (const a of attendance) {
      const rate = [...rates]
        .filter((v) => String(v.effective) <= String(a.data.date))
        .sort((x, y) =>
          String(y.effective).localeCompare(String(x.effective)),
        )[0];
      if (!rate)
        throw new AppError(
          `No effective pay rate for ${person.data.name} on ${a.data.date}.`,
        );
      const value = Number(rate.rate);
      const factor = ["Present", "Off-site"].includes(String(a.data.state))
        ? 1
        : a.data.state === "Half-day"
          ? 0.5
          : a.data.state === "Leave"
            ? rules.paidLeaveFactor
            : a.data.state === "Rest day"
              ? rules.restDayFactor
              : 0;
      days += factor;
      const basis = String(rate.basis);
      const regular =
        factor === 0
          ? 0
          : basis === "Daily"
            ? value * factor
            : basis === "Hourly"
              ? value *
                (["Leave", "Rest day"].includes(String(a.data.state))
                  ? rules.standardHours * factor
                  : Number(a.data.hours))
              : basis === "Monthly"
                ? (value / Number(d.workingDays)) * factor
                : basis === "Piece rate"
                  ? value * Number(a.data.units || 0)
                  : attendance[0].id === a.id
                    ? value
                    : 0;
      const hourly =
        basis === "Hourly"
          ? value
          : basis === "Monthly"
            ? value / Number(d.workingDays) / rules.standardHours
            : value / rules.standardHours;
      base += Math.round(regular * 100);
      overtimePay += Math.round(
        hourly * Number(a.data.overtime) * Number(d.overtimeMultiplier) * 100,
      );
    }
    const adjustments = ((d.adjustments || []) as Data[]).filter(
      (a) => a.staffId === person.id,
    );
    const allowances = adjustments.reduce(
        (n, a) => n + Math.round(Number(a.allowance || 0) * 100),
        approvedAdjustments
          .filter((a) => a.data.type === "Allowance")
          .reduce((n, a) => n + Math.round(Number(a.data.amount) * 100), 0),
      ),
      deductions = adjustments.reduce(
        (n, a) => n + Math.round(Number(a.deduction || 0) * 100),
        0,
      );
    const approvedDeductions = approvedAdjustments
      .filter((a) => a.data.type !== "Allowance")
      .reduce((n, a) => n + Math.round(Number(a.data.amount) * 100), 0);
    const totalDeductions = deductions + approvedDeductions;
    if (totalDeductions > base + overtimePay + allowances)
      throw new AppError("Payroll deductions exceed gross pay.");
    lines.push({
      staffId: person.id,
      name: person.data.name,
      staffNumber: person.data.staffNumber,
      days,
      base: base / 100,
      overtime: overtimePay / 100,
      allowances: allowances / 100,
      deductions: totalDeductions / 100,
      net: (base + overtimePay + allowances - totalDeductions) / 100,
      adjustmentIds: approvedAdjustments.map((a) => a.id),
      approvedAdjustments: approvedAdjustments.map((a) => ({
        id: a.id,
        type: a.data.type,
        amount: a.data.amount,
        advanceId: a.data.advanceId || null,
      })),
      attendanceIds: attendance.map((a) => a.id),
      formula:
        "effective rate × approved units/days/hours + overtime × multiplier + allowances − deductions",
    });
  }
  if (rules.strictAttendance && warnings.length)
    throw new AppError(
      `Payroll validation failed. ${warnings.slice(0, 3).join(" ")}`,
    );
  if (!lines.length)
    throw new AppError(
      "No approved attendance exists for this site and period.",
    );
  return {
    ...d,
    lines,
    payrollRules: rules,
    validationWarnings: warnings,
    headcount: lines.length,
    total: lines.reduce((n, l) => n + Math.round(Number(l.net) * 100), 0) / 100,
  };
}
export async function create(
  user: User,
  module: ModuleKey,
  input: Data,
  siteId: string | null,
  key?: string,
) {
  if (!moduleKeys.includes(module) || !can(user, module, "create"))
    throw new AppError(
      "You do not have permission to create this record.",
      403,
    );
  return transaction(async () => {
    if (key) {
      const prev = (await db()
        .prepare("SELECT recordId FROM idempotency WHERE key=? AND userId=?")
        .get(key, user.id)) as unknown as { recordId: string } | undefined;
      if (prev) return sanitize(user, (await record(prev.recordId))!);
    }
    await assertProjectOpen();
    let data = await prepareRecord(
      user,
      module,
      validate(module, input, undefined, await getWorkspace()),
      siteId,
    );
    await references(user, module, data, siteId);
    if (module === "staff") {
      if (!salaryAccess(user))
        throw new AppError("Staff pay rates require HR access.", 403);
      data = {
        ...data,
        qrToken: randomBytes(24).toString("hex"),
        rates: [
          {
            effective: data.rateEffective,
            rate: data.rate,
            basis: data.payBasis,
          },
        ],
      };
    }
    if (module === "payroll") {
      if (!salaryAccess(user))
        throw new AppError("Payroll preparation requires salary access.", 403);
      if (Array.isArray(input.adjustments)) {
        data.adjustments = z
          .array(
            z.object({
              staffId: z.string(),
              allowance: z.coerce.number().min(0),
              deduction: z.coerce.number().min(0),
              reason: z.string().min(1),
            }),
          )
          .parse(input.adjustments);
      }
      data = await calculatePayroll(user, siteId!, data);
    }
    const status = modules[module].approval ? "Draft" : "Approved";
    const r = await insertRecord(module, data, siteId, user.id, status);
    await audit(user.id, "Created", module, r.id, { after: data });
    if (key)
      await db()
        .prepare("INSERT INTO idempotency VALUES(?,?,?)")
        .run(key, user.id, r.id);
    return sanitize(user, r);
  });
}
export async function mutate(
  user: User,
  id: string,
  action: string,
  payload: Data,
) {
  return transaction(async () => {
    await assertProjectOpen();
    const r = await record(id);
    if (!r || !visible(user, r)) throw new AppError("Record not found.", 404);
    if (
      r.module === "stock" &&
      r.data.type === "Transfer" &&
      (!scopeAllows(user, r.siteId) ||
        !scopeAllows(user, String(r.data.destinationId)))
    )
      throw new AppError(
        "Access to both transfer sites is required to change this record.",
        403,
      );
    if (Number(payload.version) !== r.version)
      throw new AppError(
        "This record changed after you opened it. Refresh and review the latest version.",
        409,
      );
    const permission = (
      {
        update: "edit",
        submit: "submit",
        approve: "approve",
        reject: "approve",
        pay: "pay",
        reverse: "approve",
        delete: "delete",
        reissue: "edit",
        disableId: "edit",
        reroute: "approve",
      } as const
    )[action as "update"];
    if (!permission || !can(user, r.module, permission))
      throw new AppError("You do not have permission for this action.", 403);
    const before = { ...r, data: { ...r.data } };
    const reason = String(payload.reason || "").trim();
    if (
      [
        "reject",
        "reverse",
        "delete",
        "reissue",
        "disableId",
        "reroute",
      ].includes(action) &&
      reason.length < 4
    )
      throw new AppError("Enter a reason with at least four characters.");
    if (action === "update") {
      const updateData: Data = { ...r.data, ...((payload.data as Data) || {}) };
      if (r.status === "Submitted")
        throw new AppError("Return submitted records before editing them.");
      if (
        immutable(r) &&
        !["sites", "inventory", "staff", "equipment", "vendors"].includes(
          r.module,
        )
      ) {
        if (!["boq", "budgets"].includes(r.module) || r.status !== "Approved")
          throw new AppError(
            "Approved records are locked. Reverse and create a correction.",
          );
        const data = validate(r.module, updateData, r, await getWorkspace());
        if (data.unit !== r.data.unit && (await quantities(r.id)) > 0)
          throw new AppError(
            "Units cannot change after progress is approved. Create a new work item.",
          );
        await references(user, r.module, data, r.siteId, r.id);
        if (!data.reason) throw new AppError("Explain the baseline revision.");
        const revision = await insertRecord(
          r.module,
          { ...data, revisionOf: r.id, baseVersion: r.version },
          r.siteId,
          user.id,
        );
        await audit(
          user.id,
          "Baseline revision requested",
          r.module,
          revision.id,
          { before: r.data, after: data },
        );
        return revision;
      }
      let data = await prepareRecord(
        user,
        r.module,
        validate(r.module, updateData, r, await getWorkspace()),
        r.siteId,
        r,
      );
      await references(user, r.module, data, r.siteId, r.id);
      if (r.module === "staff") {
        if (!salaryAccess(user))
          throw new AppError("HR access is required.", 403);
        const rates = [...((r.data.rates || []) as Data[])];
        if (
          data.rate !== r.data.rate ||
          data.payBasis !== r.data.payBasis ||
          data.rateEffective !== r.data.rateEffective
        ) {
          if (rates.some((x) => x.effective === data.rateEffective))
            throw new AppError(
              "Use a new effective date to preserve historical rates.",
            );
          const lockedPeriod = (await records()).find(
            (x) =>
              x.module === "payroll" &&
              approved(x) &&
              String(x.data.endDate) >= String(data.rateEffective) &&
              ((x.data.lines || []) as Data[]).some((l) => l.staffId === r.id),
          );
          if (lockedPeriod)
            throw new AppError(
              "The new rate overlaps approved payroll. Use a later effective date or reverse the affected payroll.",
            );
          rates.push({
            effective: data.rateEffective,
            rate: data.rate,
            basis: data.payBasis,
          });
        }
        data = {
          ...data,
          rates,
          qrToken: r.data.qrToken,
          qrActive: r.data.qrActive !== false,
          photoId: r.data.photoId || "",
          assignmentHistory: r.data.assignmentHistory || [],
        };
      }
      if (r.module === "payroll") {
        data.adjustments = z
          .array(
            z.object({
              staffId: z.string(),
              allowance: z.coerce.number().min(0),
              deduction: z.coerce.number().min(0),
              reason: z.string().min(1),
            }),
          )
          .parse(updateData.adjustments || []);
        data = await calculatePayroll(user, r.siteId!, data);
      }
      if (r.module === "staff" && r.status === "Approved") {
        if (String(data.changeReason || "").trim().length < 4)
          throw new AppError(
            "Explain the staff profile change before requesting approval.",
          );
        const revision = await insertRecord(
          "staff",
          { ...data, revisionOf: r.id, baseVersion: r.version },
          r.siteId,
          user.id,
          "Draft",
        );
        await audit(user.id, "Staff change requested", "staff", revision.id, {
          before: r.data,
          after: data,
        });
        return sanitize(user, revision);
      }
      r.data = data;
      r.status = modules[r.module].approval ? "Draft" : "Approved";
    } else if (action === "submit") {
      if (!["Draft", "Rejected"].includes(r.status))
        throw new AppError("Only drafts or returned records can be submitted.");
      await references(
        user,
        r.module,
        r.data,
        r.siteId,
        String(r.data.revisionOf || r.id),
      );
      if (r.module === "payroll")
        r.data = await calculatePayroll(user, r.siteId!, r.data);
      r.status = "Submitted";
      r.data.reviewedBy = [];
      const route = buildApprovalPlan(
        r,
        (await getOperations()).approvalPolicies,
        await getUsers(),
        (await getWorkspace())!.allowSelfApproval,
      );
      if (route) r.data.approvalPlan = route;
      else delete r.data.approvalPlan;
      const approvalNotifications = (await getOperations()).notifications
        .approvals;
      for (const approver of (await getUsers()).filter(
        (u) =>
          u.active &&
          can(u, r.module, "approve") &&
          scopeAllows(u, r.siteId) &&
          u.id !== user.id &&
          canReviewNow(u, r) &&
          approvalNotifications,
      ))
        await notify(
          approver.id,
          "Approval requested",
          `${r.reference} is ready for your review.`,
          r.module,
        );
    } else if (action === "approve") {
      if (r.status !== "Submitted")
        throw new AppError("Only submitted records can be approved.");
      await assertApproval(user, r);
      await validateApproval(user, r);
      const ws = (await getWorkspace())!;
      const customRoute = r.data.approvalPlan
        ? applyApproval(user, r, reason)
        : null;
      const prior = (r.data.reviewedBy || []) as string[];
      if (prior.includes(user.id))
        throw new AppError("You have already reviewed this record.");
      const requiresTwo = financialValue(r.data) > ws.directorThreshold;
      const director = ["Director", "Admin"].includes(user.role);
      if (customRoute) {
        if (
          customRoute.complete &&
          requiresTwo &&
          (customRoute.plan.decisions.length < 2 || !director)
        )
          throw new AppError(
            "Amounts above the director threshold require two distinct reviews with a director or administrator giving final approval. Update the route and restart review.",
            403,
          );
        r.data.approvalPlan = customRoute.plan;
        if (customRoute.complete) {
          r.status = "Approved";
          r.data.approvedBy = user.id;
          r.data.approvedAt = new Date().toISOString();
        } else
          r.comment = `Review recorded. Awaiting the next assigned reviewer.`;
      } else if (requiresTwo && prior.length === 0) {
        r.data = { ...r.data, reviewedBy: [user.id] };
        r.comment =
          "First review complete. A different director or administrator must approve.";
      } else {
        if (requiresTwo && !director)
          throw new AppError(
            "Final approval requires a director or administrator.",
            403,
          );
        r.status = "Approved";
        r.data.approvedBy = user.id;
        r.data.approvedAt = new Date().toISOString();
      }
      if (r.status === "Approved") {
        if (
          ["boq", "budgets", "staff"].includes(r.module) &&
          r.data.revisionOf
        ) {
          const old = (await record(String(r.data.revisionOf)))!;
          const data = { ...r.data };
          delete data.revisionOf;
          delete data.baseVersion;
          await writeRecord({
            ...old,
            data:
              r.module === "staff"
                ? {
                    ...data,
                    photoId: data.photoId || old.data.photoId || "",
                    qrToken: old.data.qrToken,
                    qrActive: old.data.qrActive !== false,
                    assignmentHistory: old.data.assignmentHistory || [],
                  }
                : data,
          });
          r.status = "Archived";
          r.comment = `Applied to ${old.reference}`;
        } else await finalizeOperationalApproval(user, r);
      }
      await notify(
        r.createdBy,
        "Review updated",
        `${r.reference}: ${r.status}.`,
        r.module,
      );
      if (
        r.status === "Submitted" &&
        (await getOperations()).notifications.approvals
      )
        for (const reviewer of (await getUsers()).filter(
          (u) =>
            u.active &&
            u.id !== user.id &&
            scopeAllows(u, r.siteId) &&
            canReviewNow(u, r),
        ))
          await notify(
            reviewer.id,
            "Approval step ready",
            `${r.reference} is awaiting your assigned review.`,
            r.module,
          );
    } else if (action === "reject") {
      if (r.status !== "Submitted")
        throw new AppError("Only submitted records can be returned.");
      await assertApproval(user, r);
      if (!canReviewNow(user, r))
        throw new AppError(
          "This record is awaiting a different reviewer.",
          403,
        );
      r.status = "Rejected";
      r.comment = reason;
      await notify(
        r.createdBy,
        "Record returned",
        `${r.reference} was returned for correction.`,
        r.module,
      );
    } else if (action === "pay") {
      if (
        !["expenses", "advances", "payroll"].includes(r.module) ||
        r.status !== "Approved"
      )
        throw new AppError(
          "Only approved financial records can be marked paid.",
        );
      if (reason.length < 3) throw new AppError("Enter a payment reference.");
      if (r.data.advanceId)
        throw new AppError(
          "This expense is retired from an advance and cannot be paid again.",
        );
      r.status = "Paid";
      r.data.paymentReference = reason;
      r.data.paidAt = new Date().toISOString();
      r.data.paidBy = user.id;
    } else if (action === "reverse") {
      if (
        !["Approved", "Paid"].includes(r.status) ||
        ["sites", "inventory", "staff", "equipment", "vendors"].includes(
          r.module,
        )
      )
        throw new AppError("This record cannot be reversed.");
      await assertApproval(user, r);
      if (r.module === "stock") {
        const remaining = (await records()).filter((x) => x.id !== r.id);
        for (const site of [r.siteId, r.data.destinationId].filter(Boolean)) {
          if (
            (await stockBalance(
              String(r.data.itemId),
              String(site),
              remaining,
            )) < -0.00001
          )
            throw new AppError(
              "Reversing this movement would create negative stock. Reverse dependent movements first.",
            );
        }
      }
      if (r.module === "boq" && (await quantities(r.id)) > 0)
        throw new AppError(
          "Reverse dependent progress before reversing a BOQ baseline.",
        );
      if (
        r.module === "advances" &&
        (await records()).some(
          (x) =>
            ["expenses", "payroll-adjustments"].includes(x.module) &&
            approved(x) &&
            x.data.advanceId === r.id,
        )
      )
        throw new AppError("Reverse related retirement expenses first.");
      if (
        r.module === "attendance" &&
        (await records()).some(
          (x) =>
            x.module === "payroll" &&
            approved(x) &&
            ((x.data.lines || []) as Data[]).some((l) =>
              ((l.attendanceIds || []) as string[]).includes(r.id),
            ),
        )
      )
        throw new AppError(
          "This attendance is locked by an approved payroll. Reverse the payroll first.",
        );
      await reverseOperationalEffects(user, r, reason);
      r.status = "Reversed";
      r.data.reversalReason = reason;
      r.data.reversedAt = new Date().toISOString();
      r.data.reversedBy = user.id;
    } else if (action === "delete") {
      if (immutable(r))
        throw new AppError(
          "Approved records cannot be deleted. Use a reversal.",
        );
      r.deleted = true;
    } else if (action === "reroute") {
      if (user.role !== "Admin" || r.status !== "Submitted")
        throw new AppError(
          "Only an administrator can restart a submitted approval route.",
          403,
        );
      const route = buildApprovalPlan(
        r,
        (await getOperations()).approvalPolicies,
        await getUsers(),
        (await getWorkspace())!.allowSelfApproval,
      );
      if (route) r.data.approvalPlan = route;
      else delete r.data.approvalPlan;
      r.data.reviewedBy = [];
      r.comment = `Approval restarted: ${reason}`;
    } else if (action === "disableId") {
      if (r.module !== "staff" || !salaryAccess(user))
        throw new AppError("HR access is required to disable an ID.", 403);
      r.data.qrActive = false;
    } else if (action === "reissue") {
      if (r.module !== "staff")
        throw new AppError("Only staff IDs can be reissued.");
      r.data.qrToken = randomBytes(24).toString("hex");
      r.data.qrActive = true;
      r.data.idReissuedAt = new Date().toISOString();
    }
    await writeRecord(r);
    await audit(user.id, action, r.module, r.id, {
      before: before.data,
      after: r.data,
      from: before.status,
      to: r.status,
      reason,
    });
    return sanitize(user, (await record(r.id)) || r);
  });
}

export async function importBoq(user: User, input: Data[], siteId: string) {
  if (!can(user, "boq", "create"))
    throw new AppError("BOQ import access is required.", 403);
  return transaction(async () => {
    await assertProjectOpen();
    await relation(user, siteId, "sites");
    if (!scopeAllows(user, siteId))
      throw new AppError("This site is outside your access.", 403);
    const existing = new Set(
      (await records())
        .filter((r) => r.module === "boq")
        .map((r) => String(r.data.code).toLowerCase()),
    );
    const workspace = await getWorkspace();
    const validated = input.map((row, index) => {
      const data = validate("boq", row, undefined, workspace),
        code = String(data.code).toLowerCase();
      if (existing.has(code))
        throw new AppError(`Row ${index + 1}: item code is already in use.`);
      existing.add(code);
      if (data.replacesId)
        throw new AppError("Import new work items without correction links.");
      return { module: "boq" as const, data, siteId, createdBy: user.id };
    });
    return insertRecordsBatch(validated);
  });
}
