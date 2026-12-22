import { sweepReminders } from "../lib/reminders";
import { createExpenseBatch } from "../lib/expense-service";
import { expenseCategory, expenseTotal } from "../lib/expense-entry";
import { test } from "node:test";
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import {
  create,
  mutate,
  getSnapshot,
  importBoq,
  quantities,
  stockBalance,
  calculatePayroll,
  visible,
} from "../lib/engine";
import { db, saveWorkspace, record, records, getAudit } from "../lib/db";
import { quantity } from "../lib/metrics";
import { saveOperations, getOperations } from "../lib/operations-store";
import { defaultOperations } from "../lib/operations-config";
import { inventoryPosition } from "../lib/inventory-math";
import { plannedQuantity } from "../lib/planning";
import { listRecords } from "../lib/queries";
import { recordAttendanceScan } from "../lib/attendance-scan";
import { renderExport } from "../lib/export-renderer";
import { PDFDocument } from "pdf-lib";
import { accessFingerprint, runReportJob } from "../lib/report-jobs";
import { type User, type Data, type ERPRecord } from "../lib/config";
process.env.DATABASE_PATH = path.join(
  tmpdir(),
  `etecton-test-${randomUUID()}.sqlite`,
);
const admin: User = {
  id: randomUUID(),
  name: "Administrator",
  email: "admin@example.test",
  role: "Admin",
  sites: [],
  permissions: {},
  approvalLimit: 0,
  active: true,
  mfa: true,
  mustChangePassword: false,
};
const director: User = {
  ...admin,
  id: randomUUID(),
  name: "Director",
  email: "director@example.test",
  role: "Director",
};
const manager: User = {
  ...admin,
  id: randomUUID(),
  name: "Manager",
  email: "manager@example.test",
  role: "Project manager",
};
let siteA: ERPRecord,
  siteB: ERPRecord,
  boq: ERPRecord,
  material: ERPRecord,
  employee: ERPRecord;
async function transition(
  user: User,
  r: ERPRecord,
  action: string,
  extra: Data = {},
) {
  return mutate(user, r.id, action, {
    version: (await record(r.id))!.version,
    ...extra,
  });
}
async function approve(r: ERPRecord) {
  await transition(admin, r, "submit");
  return transition(
    ["payroll", "staff", "payroll-adjustments"].includes(r.module)
      ? director
      : manager,
    r,
    "approve",
  );
}
test("Construction ERP controls and reconciliation", async (t) => {
  await saveWorkspace({
    company: "Test Company",
    project: "Pilot",
    reference: "ET-001",
    client: "",
    location: "Jigawa",
    budget: 10000000,
    startDate: "2026-01-01",
    endDate: "2027-12-31",
    currency: "NGN",
    timezone: "Africa/Lagos",
    allowSelfApproval: false,
    selfApprovalReason: "",
    requireMfa: true,
    approvalThreshold: 1000000,
    directorThreshold: 5000000,
  });
  for (const u of [admin, manager, director])
    await db()
      .prepare(
        "INSERT INTO users(id,name,email,role,password) VALUES(?,?,?,?,?)",
      )
      .run(u.id, u.name, u.email, u.role, "test-hash");
  siteA = await create(
    admin,
    "sites",
    {
      name: "Site A",
      location: "North",
      lead: "Lead",
      startDate: "2026-01-01",
      state: "Active",
    },
    null,
  );
  siteB = await create(
    admin,
    "sites",
    {
      name: "Site B",
      location: "South",
      lead: "Lead",
      startDate: "2026-01-01",
      state: "Active",
    },
    null,
  );
  await t.test(
    "Simple expense entries require only date, description and amount",
    async () => {
      const expense = await create(
        admin,
        "expenses",
        {
          date: "2026-12-08",
          description: "Water for mixing and curing",
          amount: 30000,
        },
        siteA.id,
      );
      assert.equal(expense.status, "Draft");
      assert.equal(expense.data.amount, 30000);
      assert.equal(expense.data.category, undefined);
      assert.equal(expense.data.paymentMethod, undefined);
      assert.equal(expenseCategory(expense.data.category), "Uncategorised");
      const uncategorised = await listRecords(
        admin,
        new URLSearchParams({ module: "expenses", search: "Uncategorised" }),
      );
      assert.ok(uncategorised.records.some((row) => row.id === expense.id));
      const detailed = await create(
        admin,
        "expenses",
        {
          date: "2026-12-08",
          description: "Fuel",
          amount: 5000,
          vendor: "Existing supplier",
          category: "Fuel",
          paymentMethod: "Cash",
          notes: "Original note",
        },
        siteA.id,
      );
      const updated = await transition(admin, detailed, "update", {
        data: {
          date: "2026-12-08",
          description: "Fuel delivery",
          amount: 6000,
        },
      });
      assert.equal(updated.data.vendor, "Existing supplier");
      assert.equal(updated.data.category, "Fuel");
      assert.equal(updated.data.paymentMethod, "Cash");
      assert.equal(updated.data.notes, "Original note");
      assert.equal(expenseTotal(["0.10", "0.20"]), 0.3);
      assert.equal(expenseTotal([30000, 12000, 12000, 28000]), 82000);
    },
  );
  await t.test(
    "Daily expense batches save atomically and retry without duplicates",
    async () => {
      const input = {
        date: "2026-12-09",
        siteId: siteA.id,
        idempotencyKey: randomUUID(),
        items: [
          {
            id: randomUUID(),
            data: { description: "Car fuelling", amount: 60000 },
          },
          { id: randomUUID(), data: { description: "Driver", amount: 37500 } },
        ],
      };
      const saved = await createExpenseBatch(admin, input);
      assert.equal(saved.length, 2);
      assert.ok(
        saved.every(
          (row) => row.data.date === input.date && row.status === "Draft",
        ),
      );
      const beforeRetry = (await records()).length;
      assert.deepEqual(
        (await createExpenseBatch(admin, input)).map((row) => row.id),
        saved.map((row) => row.id),
      );
      assert.equal((await records()).length, beforeRetry);
      await assert.rejects(
        () =>
          createExpenseBatch(admin, {
            ...input,
            items: [
              {
                ...input.items[0],
                data: { description: "Changed after save", amount: 1 },
              },
            ],
          }),
        /already saved/,
      );
      const failing = {
        ...input,
        idempotencyKey: randomUUID(),
        items: [
          input.items[0],
          {
            id: randomUUID(),
            data: {
              description: "Invalid category",
              amount: 1000,
              category: "Not a configured category",
            },
          },
        ],
      };
      await assert.rejects(
        () => createExpenseBatch(admin, failing),
        /Expense 2/,
      );
      assert.equal(
        (await records()).length,
        beforeRetry,
        "No partial expense batch may survive a later line failure",
      );
      const engineer = {
        ...admin,
        role: "Site engineer" as const,
        sites: [siteA.id],
      };
      await assert.rejects(
        () =>
          createExpenseBatch(engineer, {
            ...input,
            siteId: siteB.id,
            idempotencyKey: randomUUID(),
          }),
        /accessible|access/,
      );
      await assert.rejects(
        () => createExpenseBatch({ ...admin, role: "Viewer" }, input),
        /permission/,
      );
      assert.equal((await records()).length, beforeRetry);
    },
  );
  await t.test("RBAC denies writes and isolates site records", async () => {
    const engineer: User = {
      ...manager,
      role: "Site engineer",
      sites: [siteA.id],
    };
    assert.equal(visible(engineer, siteB), false);
    await assert.rejects(
      () => create(engineer, "inventory", {}, null),
      /permission/,
    );
    await assert.rejects(
      () =>
        create(
          engineer,
          "expenses",
          {
            date: "2026-12-16",
            description: "Fuel",
            category: "Fuel",
            vendor: "Vendor",
            amount: 1000,
            paymentMethod: "Cash",
          },
          siteB.id,
        ),
      /accessible|access/,
    );
  });
  await t.test("BOQ baseline requires another approver", async () => {
    boq = await create(
      admin,
      "boq",
      {
        code: "IBD-001",
        name: "IBD installation",
        package: "Drainage",
        unit: "m",
        target: 15734,
        rate: 8500,
        startDate: "2026-01-01",
        endDate: "2027-12-31",
        reason: "Initial approved contract baseline",
      },
      siteA.id,
    );
    await transition(admin, boq, "submit");
    await assert.rejects(
      () => transition(admin, boq, "approve"),
      /different person/,
    );
    boq = await transition(manager, boq, "approve");
    assert.equal(boq.status, "Approved");
  });
  await t.test(
    "PRD example reconciles 1,000 / 15,734 with 14,734 remaining and 6.36% (standard rounding)",
    async () => {
      const report = await create(
        admin,
        "daily-reports",
        {
          date: "2026-12-16",
          shift: "Day",
          weather: "Clear",
          description: "IBD work",
          lines: [
            { workItemId: boq.id, quantity: 1000, section: "CH 0+000–1+000" },
          ],
        },
        siteA.id,
      );
      assert.equal(await quantities(boq.id), 0);
      await approve(report);
      const q = await quantities(boq.id);
      assert.equal(q, 1000);
      assert.equal(15734 - q, 14734);
      assert.equal(((q / 15734) * 100).toFixed(2), "6.36");
      assert.equal(quantity(boq.id, await records()), q);
    },
  );
  await t.test(
    "Approved progress is immutable and stale edits are rejected",
    async () => {
      const r = (await records()).find((r) => r.module === "daily-reports")!;
      await assert.rejects(
        () => mutate(admin, r.id, "update", { version: 1, data: r.data }),
        /changed/,
      );
      await assert.rejects(
        () => transition(admin, r, "update", { data: r.data }),
        /locked/,
      );
    },
  );
  await t.test(
    "Expense approval and payment are separate, paid records are immutable",
    async () => {
      const expense = await create(
        admin,
        "expenses",
        {
          date: "2026-12-16",
          description: "Fuel",
          category: "Fuel",
          vendor: "Vendor",
          amount: 82000,
          paymentMethod: "Bank transfer",
        },
        siteA.id,
      );
      let r = await approve(expense);
      assert.equal(r.status, "Approved");
      r = await transition(admin, r, "pay", { reason: "BANK-2026-001" });
      assert.equal(r.status, "Paid");
      assert.equal(r.data.paymentReference, "BANK-2026-001");
      await assert.rejects(
        () => transition(admin, r, "update", { data: r.data }),
        /locked/,
      );
    },
  );
  await t.test(
    "Stock blocks negative balances and transfers reconcile at both sites",
    async () => {
      material = await create(
        admin,
        "inventory",
        {
          code: "CEM",
          name: "Cement",
          category: "Cement & concrete",
          unit: "bags",
          reorderLevel: 10,
          cost: 9500,
        },
        null,
      );
      const receipt = await create(
        admin,
        "stock",
        {
          date: "2026-12-16",
          itemId: material.id,
          type: "Receipt",
          quantity: 100,
          description: "Delivery",
        },
        siteA.id,
      );
      await approve(receipt);
      const issue = await create(
        admin,
        "stock",
        {
          date: "2026-12-16",
          itemId: material.id,
          type: "Issue",
          quantity: 101,
          description: "Crew issue",
        },
        siteA.id,
      );
      await transition(admin, issue, "submit");
      await assert.rejects(
        () => transition(manager, issue, "approve"),
        /Insufficient stock/,
      );
      const transfer = await create(
        admin,
        "stock",
        {
          date: "2026-12-16",
          itemId: material.id,
          type: "Transfer",
          quantity: 25,
          destinationId: siteB.id,
          description: "Transfer to south",
        },
        siteA.id,
      );
      await approve(transfer);
      assert.equal(await stockBalance(material.id, siteA.id), 75);
      assert.equal(await stockBalance(material.id, siteB.id), 25);
      await assert.rejects(
        () =>
          transition(manager, receipt, "reverse", {
            reason: "Incorrect receipt",
          }),
        /negative stock/,
      );
    },
  );
  await t.test("Offline retries create only one record", async () => {
    const data = {
      date: "2026-12-16",
      description: "Transport",
      category: "Transport",
      vendor: "Vendor",
      amount: 1000,
      paymentMethod: "Cash",
    };
    const key = randomUUID();
    const a = await create(admin, "expenses", data, siteA.id, key),
      b = await create(admin, "expenses", data, siteA.id, key);
    assert.equal(a.id, b.id);
  });
  await t.test(
    "Payroll uses effective rates and approved attendance, blocks reuse",
    async () => {
      employee = await create(
        admin,
        "staff",
        {
          staffNumber: "ET-001",
          name: "Test Worker",
          trade: "Mason",
          employmentType: "Casual",
          startDate: "2026-01-01",
          payBasis: "Daily",
          rate: 8000,
          rateEffective: "2026-01-01",
          state: "Active",
        },
        siteA.id,
      );
      employee = await approve(employee);
      const attendance = await create(
        admin,
        "attendance",
        {
          date: "2026-12-15",
          staffId: employee.id,
          state: "Present",
          hours: 8,
          overtime: 2,
        },
        siteA.id,
      );
      await approve(attendance);
      const draft = await create(
        admin,
        "attendance",
        {
          date: "2026-12-16",
          staffId: employee.id,
          state: "Present",
          hours: 8,
          overtime: 0,
        },
        siteA.id,
      );
      assert.equal(draft.status, "Draft");
      const inputs = {
        name: "December week 3",
        startDate: "2026-12-14",
        endDate: "2026-12-20",
        workingDays: 26,
        overtimeMultiplier: 1.5,
      };
      const calculated = await calculatePayroll(admin, siteA.id, inputs);
      assert.equal(calculated.total, 11000);
      const payroll = await create(admin, "payroll", inputs, siteA.id);
      await approve(payroll);
      await assert.rejects(
        () => calculatePayroll(admin, siteA.id, inputs),
        /already included/,
      );
      await assert.rejects(
        () =>
          transition(manager, attendance, "reverse", {
            reason: "Incorrect attendance",
          }),
        /locked by an approved payroll/,
      );
    },
  );
  await t.test(
    "Salary data and QR secrets are excluded from general staff access",
    async () => {
      const engineer: User = {
        ...manager,
        role: "Site engineer",
        sites: [siteA.id],
      };
      const snapshot = await getSnapshot(engineer),
        staff = snapshot.records.find((r) => r.id === employee.id)!;
      assert.equal(staff.data.rate, undefined);
      assert.equal(staff.data.rates, undefined);
      assert.equal(staff.data.qrToken, undefined);
      assert.equal(
        snapshot.records.some((r) => r.module === "payroll"),
        false,
      );
      assert.equal(snapshot.audit.length, 0);
    },
  );
  await t.test("Every material action has audit history", async () => {
    const events = await getAudit();
    assert.ok(events.some((e) => e.action === "approve"));
    assert.ok(events.some((e) => e.action === "pay"));
    assert.ok(events.some((e) => JSON.parse(e.detail).before));
  });
  await t.test(
    "BOQ revisions retain identity and require approval before taking effect",
    async () => {
      const current = (await record(boq.id))!;
      const revision = await transition(admin, current, "update", {
        data: {
          ...current.data,
          target: 16000,
          reason: "Approved variation to contract scope",
        },
      });
      assert.equal((await record(boq.id))!.data.target, 15734);
      await approve(revision);
      assert.equal((await record(boq.id))!.data.target, 16000);
      assert.equal((await record(revision.id))!.status, "Archived");
      assert.equal(await quantities(boq.id), 1000);
    },
  );
  await t.test(
    "Destination-only stock viewers receive a sanitized inbound transfer",
    async () => {
      const keeper: User = {
        ...manager,
        role: "Storekeeper",
        sites: [siteB.id],
      };
      const snap = await getSnapshot(keeper);
      const transfer = snap.records.find(
        (r) => r.module === "stock" && r.data.transferReference,
      );
      assert.ok(transfer);
      assert.equal(transfer.siteId, siteB.id);
      assert.equal(transfer.data.type, "Receipt");
      assert.equal(transfer.data.destinationId, undefined);
      assert.equal(transfer.data.quantity, 25);
    },
  );
  await t.test(
    "A report cannot hide a target overrun by splitting its lines",
    async () => {
      const report = await create(
        admin,
        "daily-reports",
        {
          date: "2026-12-17",
          shift: "Day",
          weather: "Clear",
          description: "Multiple sections",
          lines: [
            { workItemId: boq.id, quantity: 8000, section: "First section" },
            { workItemId: boq.id, quantity: 8000, section: "Second section" },
          ],
        },
        siteA.id,
      );
      await transition(admin, report, "submit");
      await assert.rejects(
        () => transition(manager, report, "approve"),
        /exceeds/,
      );
    },
  );
  await t.test(
    "MFA and approval amount limits are enforced on the server",
    async () => {
      const expense = await create(
        admin,
        "expenses",
        {
          date: "2026-12-16",
          description: "Controlled expense",
          category: "Fuel",
          vendor: "Vendor",
          amount: 2000,
          paymentMethod: "Cash",
        },
        siteA.id,
      );
      await transition(admin, expense, "submit");
      await assert.rejects(
        () => transition({ ...manager, mfa: false }, expense, "approve"),
        /two-factor/,
      );
      await assert.rejects(
        () =>
          transition({ ...manager, approvalLimit: 1000 }, expense, "approve"),
        /approval limit/,
      );
    },
  );
  await t.test(
    "High-value expenses require two different reviewers",
    async () => {
      const expense = await create(
        admin,
        "expenses",
        {
          date: "2026-12-16",
          description: "High value contract payment",
          category: "Subcontractors",
          vendor: "Contractor",
          amount: 6000000,
          paymentMethod: "Bank transfer",
        },
        siteA.id,
      );
      await transition(admin, expense, "submit");
      const first = await transition(
        { ...manager, approvalLimit: 10000000 },
        expense,
        "approve",
      );
      assert.equal(first.status, "Submitted");
      await assert.rejects(
        () =>
          transition({ ...manager, approvalLimit: 10000000 }, first, "approve"),
        /already reviewed/,
      );
      const final = await transition(director, first, "approve");
      assert.equal(final.status, "Approved");
    },
  );
  await t.test(
    "Backdated rate changes cannot rewrite approved payroll inputs",
    async () => {
      const current = (await record(employee.id))!;
      await assert.rejects(
        () =>
          transition(admin, current, "update", {
            data: { ...current.data, rate: 9000, rateEffective: "2026-12-15" },
          }),
        /overlaps approved payroll/,
      );
    },
  );
  await t.test(
    "Cash advance retirements cannot exceed funds issued or be paid twice",
    async () => {
      const advance = await create(
        admin,
        "advances",
        {
          date: "2026-12-16",
          custodian: "Custodian",
          description: "Site float",
          amount: 1000,
        },
        siteA.id,
      );
      const approvedAdvance = await approve(advance);
      await transition(admin, approvedAdvance, "pay", {
        reason: "BANK-ADV-001",
      });
      const expense = await create(
        admin,
        "expenses",
        {
          date: "2026-12-16",
          description: "Advance retirement",
          category: "Transport",
          vendor: "Vendor",
          amount: 1000,
          paymentMethod: "Cash",
          advanceId: advance.id,
        },
        siteA.id,
      );
      const approvedExpense = await approve(expense);
      await assert.rejects(
        () =>
          transition(admin, approvedExpense, "pay", {
            reason: "Duplicate payment",
          }),
        /cannot be paid again/,
      );
      const excess = await create(
        admin,
        "expenses",
        {
          date: "2026-12-16",
          description: "Excess retirement",
          category: "Transport",
          vendor: "Vendor",
          amount: 1,
          paymentMethod: "Cash",
          advanceId: advance.id,
        },
        siteA.id,
      );
      await transition(admin, excess, "submit");
      await assert.rejects(
        () => transition(manager, excess, "approve"),
        /exceeds the paid advance/,
      );
    },
  );
  await t.test(
    "Sequential and parallel approval routes enforce each reviewer gate",
    async () => {
      const config = structuredClone(defaultOperations);
      config.approvalPolicies = [
        {
          id: "route",
          name: "Two step finance review",
          module: "expenses",
          category: "Fuel",
          siteId: siteA.id,
          minAmount: 0,
          maxAmount: null,
          active: true,
          steps: [
            {
              id: "manager",
              name: "Site review",
              mode: "any",
              roles: [],
              users: [manager.id],
            },
            {
              id: "director",
              name: "Finance review",
              mode: "all",
              roles: [],
              users: [director.id],
            },
          ],
        },
      ];
      await saveOperations(config);
      const expense = await create(
        admin,
        "expenses",
        {
          date: "2026-12-17",
          description: "Routed diesel purchase",
          category: "Fuel",
          vendor: "Depot",
          amount: 500,
          paymentMethod: "Cash",
        },
        siteA.id,
      );
      await transition(admin, expense, "submit");
      await assert.rejects(
        () => transition(director, expense, "approve"),
        /different reviewer/,
      );
      assert.equal(
        (await transition(manager, expense, "approve")).status,
        "Submitted",
      );
      assert.equal(
        (await transition(director, expense, "approve")).status,
        "Approved",
      );
      config.approvalPolicies[0].steps = [
        {
          id: "parallel",
          name: "Joint review",
          mode: "all",
          roles: [],
          users: [manager.id, director.id],
        },
      ];
      await saveOperations(config);
      const next = await create(
        admin,
        "expenses",
        {
          date: "2026-12-17",
          description: "Joint diesel purchase",
          category: "Fuel",
          vendor: "Depot",
          amount: 600,
          paymentMethod: "Cash",
        },
        siteA.id,
      );
      await transition(admin, next, "submit");
      assert.equal(
        (await transition(manager, next, "approve")).status,
        "Submitted",
      );
      assert.equal(
        (await transition(director, next, "approve")).status,
        "Approved",
      );
      await saveOperations(structuredClone(defaultOperations));
    },
  );
  await t.test(
    "Unit conversions, store transfers, valuation and physical counts reconcile",
    async () => {
      const item = await create(
        admin,
        "inventory",
        {
          code: "CEM-TEST",
          name: "Test cement",
          unit: "kg",
          cost: 10,
          reorderLevel: 5,
          category: "Cement & concrete",
          conversions: [{ unit: "bag", factor: 50 }],
        },
        null,
      );
      const store = await create(
          admin,
          "stores",
          {
            name: "Main store",
            location: "Gate",
            lead: "Custodian",
            state: "Active",
          },
          siteA.id,
        ),
        store2 = await create(
          admin,
          "stores",
          {
            name: "Second store",
            location: "Yard",
            lead: "Custodian",
            state: "Active",
          },
          siteA.id,
        );
      const receipt = await approve(
        await create(
          admin,
          "stock",
          {
            date: "2026-12-17",
            itemId: item.id,
            type: "Receipt",
            quantity: 2,
            entryUnit: "bag",
            unitCost: 10,
            storeId: store.id,
            batch: "LOT-1",
            expiryDate: "2027-12-31",
            description: "Opening bags",
          },
          siteA.id,
        ),
      );
      assert.equal(receipt.data.baseQuantity, 100);
      await approve(
        await create(
          admin,
          "stock",
          {
            date: "2026-12-18",
            itemId: item.id,
            type: "Receipt",
            quantity: 100,
            unitCost: 20,
            storeId: store.id,
            description: "Second receipt",
          },
          siteA.id,
        ),
      );
      await approve(
        await create(
          admin,
          "stock",
          {
            date: "2026-12-19",
            itemId: item.id,
            type: "Issue",
            quantity: 50,
            storeId: store.id,
            description: "Production",
          },
          siteA.id,
        ),
      );
      let all = await records();
      assert.equal(inventoryPosition(item, siteA.id, all, "FIFO").value, 2500);
      assert.equal(
        inventoryPosition(item, siteA.id, all, "Weighted average").value,
        2250,
      );
      await approve(
        await create(
          admin,
          "stock",
          {
            date: "2026-12-20",
            itemId: item.id,
            type: "Transfer",
            quantity: 20,
            storeId: store.id,
            destinationId: siteA.id,
            destinationStoreId: store2.id,
            description: "Move to yard",
          },
          siteA.id,
        ),
      );
      all = await records();
      assert.equal(inventoryPosition(item, siteA.id, all).quantity, 150);
      assert.equal(
        inventoryPosition(
          item,
          siteA.id,
          all,
          "Standard",
          "9999-12-31",
          store2.id,
        ).quantity,
        20,
      );
      const stale = await create(
        admin,
        "stock-counts",
        {
          date: "2026-12-21",
          itemId: item.id,
          storeId: store2.id,
          countedQuantity: 18,
          description: "Physical verification",
        },
        siteA.id,
      );
      await approve(
        await create(
          admin,
          "stock",
          {
            date: "2026-12-21",
            itemId: item.id,
            type: "Receipt",
            quantity: 1,
            storeId: store2.id,
            description: "New delivery",
          },
          siteA.id,
        ),
      );
      await transition(admin, stale, "submit");
      await assert.rejects(
        () => transition(manager, stale, "approve"),
        /Stock changed/,
      );
      const count = await approve(
        await create(
          admin,
          "stock-counts",
          {
            date: "2026-12-22",
            itemId: item.id,
            storeId: store2.id,
            countedQuantity: 18,
            description: "Recount",
          },
          siteA.id,
        ),
      );
      assert.equal(
        inventoryPosition(
          item,
          siteA.id,
          await records(),
          "Standard",
          "9999-12-31",
          store2.id,
        ).quantity,
        18,
      );
      await transition(manager, count, "reverse", {
        reason: "Count was incorrect",
      });
      assert.equal(
        inventoryPosition(
          item,
          siteA.id,
          await records(),
          "Standard",
          "9999-12-31",
          store2.id,
        ).quantity,
        21,
      );
    },
  );
  await t.test(
    "Dated production targets cap at BOQ and replace the linear plan",
    async () => {
      const target = await approve(
        await create(
          admin,
          "targets",
          {
            date: "2027-01-01",
            workItemId: boq.id,
            quantity: 300,
            description: "January plan",
          },
          siteA.id,
        ),
      );
      assert.equal(
        plannedQuantity((await record(boq.id))!, await records(), "2026-12-31"),
        0,
      );
      assert.equal(
        plannedQuantity((await record(boq.id))!, await records(), "2027-01-01"),
        300,
      );
      const excess = await create(
        admin,
        "targets",
        {
          date: "2027-02-01",
          workItemId: boq.id,
          quantity: 1000000,
          description: "Excess plan",
        },
        siteA.id,
      );
      await transition(admin, excess, "submit");
      await assert.rejects(
        () => transition(manager, excess, "approve"),
        /exceed/,
      );
      await transition(manager, target, "reverse", {
        reason: "Replace planning test",
      });
    },
  );
  await t.test(
    "Staff revisions retain identity; resource transfers can be reversed",
    async () => {
      const current = (await record(employee.id))!,
        revision = await transition(admin, current, "update", {
          data: {
            ...current.data,
            trade: "Senior operator",
            changeReason: "Promotion after performance review",
          },
        });
      assert.equal((await record(employee.id))!.data.trade, current.data.trade);
      await approve(revision);
      assert.equal((await record(employee.id))!.data.trade, "Senior operator");
      const transfer = await approve(
        await create(
          admin,
          "resource-transfers",
          {
            date: "2026-12-17",
            type: "Staff",
            staffId: employee.id,
            destinationId: siteB.id,
            description: "Temporary assignment",
          },
          siteA.id,
        ),
      );
      assert.equal((await record(employee.id))!.siteId, siteB.id);
      await transition(manager, transfer, "reverse", {
        reason: "Assignment cancelled",
      });
      assert.equal((await record(employee.id))!.siteId, siteA.id);
    },
  );
  await t.test(
    "QR attendance is scoped, duplicate safe, and remains a draft",
    async () => {
      const staff = (await record(employee.id))!,
        token = String(staff.data.qrToken);
      const checked = await recordAttendanceScan(
        admin,
        token,
        "In",
        new Date("2027-03-01T07:00:00Z"),
      );
      assert.equal(checked.status, "Draft");
      await assert.rejects(
        () =>
          recordAttendanceScan(
            admin,
            token,
            "In",
            new Date("2027-03-01T07:01:00Z"),
          ),
        /already checked/,
      );
      const out = await recordAttendanceScan(
        admin,
        token,
        "Out",
        new Date("2027-03-01T16:00:00Z"),
      );
      assert.equal(out.data.hours, 8);
      assert.equal(out.data.overtime, 1);
      await assert.rejects(
        () =>
          recordAttendanceScan(
            { ...admin, sites: [siteB.id] },
            token,
            "In",
            new Date("2027-03-02T07:00:00Z"),
          ),
        /outside/,
      );
    },
  );
  await t.test(
    "Approved payroll adjustments are included once and locked",
    async () => {
      const adjustment = await approve(
        await create(
          admin,
          "payroll-adjustments",
          {
            date: "2027-03-01",
            staffId: employee.id,
            type: "Allowance",
            amount: 750,
            description: "Travel allowance",
          },
          siteA.id,
        ),
      );
      const attendance = (await records()).find(
        (r) =>
          r.module === "attendance" &&
          r.data.staffId === employee.id &&
          r.data.date === "2027-03-01",
      )!;
      await approve(attendance);
      const run = await create(
        admin,
        "payroll",
        {
          name: "March test",
          startDate: "2027-03-01",
          endDate: "2027-03-01",
          workingDays: 26,
          overtimeMultiplier: 1.5,
        },
        siteA.id,
      );
      const line = (run.data.lines as Data[]).find(
        (l) => l.staffId === employee.id,
      )!;
      assert.ok((line.adjustmentIds as string[]).includes(adjustment.id));
      assert.equal(line.allowances, 750);
      await approve(run);
      await assert.rejects(
        () =>
          transition(director, adjustment, "reverse", {
            reason: "Cannot change posted allowance",
          }),
        /locked by approved payroll/,
      );
    },
  );
  await t.test(
    "Document revision chains preserve the previous approved version",
    async () => {
      const original = await approve(
        await create(
          admin,
          "documents",
          {
            name: "Drawing A",
            category: "Drawing",
            revision: "A",
            shared: "Internal",
            description: "First issued drawing",
          },
          siteA.id,
        ),
      );
      const revision = await approve(
        await create(
          admin,
          "documents",
          {
            ...original.data,
            revision: "B",
            supersedesId: original.id,
            description: "Revised drawing",
          },
          siteA.id,
        ),
      );
      assert.equal((await record(original.id))!.status, "Archived");
      await transition(manager, revision, "reverse", {
        reason: "Revision withdrawn",
      });
      assert.equal((await record(original.id))!.status, "Approved");
    },
  );
  await t.test(
    "Server lists respect sites, pagination and safe search",
    async () => {
      const page = await listRecords(
        { ...admin, sites: [siteA.id] },
        new URLSearchParams({ module: "expenses", page: "0", limit: "2" }),
      );
      assert.ok(page.total > 2);
      assert.equal(page.records.length, 2);
      assert.ok(page.records.every((r) => r.siteId === siteA.id));
      assert.equal(
        (
          await listRecords(
            admin,
            new URLSearchParams({ module: "expenses", search: "%' OR 1=1--" }),
          )
        ).total,
        0,
      );
    },
  );
  await t.test(
    "Native PDF and persisted report jobs generate authorized downloads",
    async () => {
      const pdf = await renderExport(
        admin,
        new URLSearchParams({
          module: "progress",
          format: "pdf",
          from: "2026-01-01",
          to: "2027-12-31",
        }),
      );
      const bytes = await pdf.arrayBuffer();
      assert.ok((await PDFDocument.load(bytes)).getPageCount() > 0);
      const id = randomUUID();
      await db()
        .prepare(
          "INSERT INTO report_jobs(id,userId,filters,status,createdAt) VALUES(?,?,?,'Queued',?)",
        )
        .run(
          id,
          admin.id,
          JSON.stringify({
            module: "expenses",
            format: "xlsx",
            from: "2026-01-01",
            to: "2027-12-31",
            _access: accessFingerprint(admin),
          }),
          new Date().toISOString(),
        );
      await runReportJob(id);
      assert.equal(
        (
          await db()
            .prepare("SELECT status FROM report_jobs WHERE id=?")
            .get(id)
        )?.status,
        "Ready",
      );
    },
  );
  await t.test(
    "Closed projects reject new operational transactions",
    async () => {
      const config = await getOperations();
      await saveOperations({ ...config, projectStatus: "Completed" });
      await assert.rejects(
        () => create(admin, "tasks", {}, siteA.id),
        /project is closed/,
      );
      await saveOperations(config);
    },
  );
  await t.test(
    "Bulk BOQ imports are atomic and reject duplicate codes",
    async () => {
      const template = {
        name: "Imported task",
        package: "Road",
        unit: "m",
        target: 20,
        rate: 10,
        startDate: "2027-01-01",
        endDate: "2027-12-31",
        reason: "Approved tender scope",
      };
      const before = (await records()).length;
      await assert.rejects(
        () =>
          importBoq(
            admin,
            [
              { ...template, code: "BATCH-1" },
              { ...template, code: "BATCH-1" },
            ],
            siteA.id,
          ),
        /already in use/,
      );
      assert.equal((await records()).length, before);
      const imported = await importBoq(
        admin,
        Array.from({ length: 30 }, (_, i) => ({
          ...template,
          code: `BATCH-${i + 1}`,
        })),
        siteA.id,
      );
      assert.equal(imported.length, 30);
      assert.ok(imported.every((r) => r.status === "Draft"));
    },
  );
  await t.test(
    "Custom cost categories and optional receipt costs are validated",
    async () => {
      const config = await getOperations();
      await saveOperations({ ...config, customCategories: ["Survey fees"] });
      const expense = await create(
        admin,
        "expenses",
        {
          date: "2026-12-17",
          description: "Survey fieldwork",
          category: "Survey fees",
          vendor: "Surveyor",
          amount: 200,
          paymentMethod: "Cash",
        },
        siteA.id,
      );
      assert.equal(expense.data.category, "Survey fees");
      const receipt = await approve(
        await create(
          admin,
          "stock",
          {
            date: "2027-12-01",
            itemId: material.id,
            type: "Receipt",
            quantity: 1,
            unitCost: "",
            description: "Catalog cost receipt",
          },
          siteA.id,
        ),
      );
      assert.equal(receipt.data.approvedUnitCost, Number(material.data.cost));
      await saveOperations(config);
    },
  );
  await t.test(
    "Daily reminders do not duplicate within the same day",
    async () => {
      const first = await sweepReminders("2027-12-28"),
        second = await sweepReminders("2027-12-28");
      assert.ok(first > 0);
      assert.equal(second, 0);
    },
  );
});
