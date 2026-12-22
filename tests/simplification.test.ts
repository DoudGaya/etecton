import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  PRIMARY_FIELDS,
  primaryFieldKeys,
  relevantField,
} from "../lib/form-layout";
import { simpleInput, formDefaults } from "../lib/simple-input";
import {
  moduleKeys,
  modules,
  today,
  type Data,
  type ERPRecord,
  type User,
  type Workspace,
} from "../lib/config";
import { create, mutate } from "../lib/engine";
import { db, record, records, saveWorkspace } from "../lib/db";

process.env.DATABASE_PATH = path.join(
  tmpdir(),
  `etecton-simple-${randomUUID()}.sqlite`,
);
const user: User = {
  id: randomUUID(),
  name: "Admin",
  email: "simple-admin@example.invalid",
  role: "Admin",
  sites: [],
  permissions: {},
  approvalLimit: 0,
  active: true,
  mfa: true,
  mustChangePassword: false,
};
const reviewer: User = {
  ...user,
  id: randomUUID(),
  name: "Manager",
  email: "simple-reviewer@example.invalid",
  role: "Director",
};
const workspace: Workspace = {
  company: "Simplification tests",
  project: "Project",
  reference: "TEST",
  client: "",
  location: "Test site",
  budget: 10000000,
  startDate: "2026-01-01",
  endDate: "2027-12-31",
  currency: "NGN",
  timezone: "Africa/Lagos",
  allowSelfApproval: false,
  selfApprovalReason: "",
  requireMfa: false,
  approvalThreshold: 1000000,
  directorThreshold: 5000000,
};

test("Every record moduleName has an everyday form and correct conditional fields", () => {
  assert.deepEqual(Object.keys(PRIMARY_FIELDS).sort(), [...moduleKeys].sort());
  for (const moduleName of moduleKeys) {
    assert.ok(
      PRIMARY_FIELDS[moduleName].length > 0 &&
        PRIMARY_FIELDS[moduleName].length <= 5,
      moduleName,
    );
    for (const key of PRIMARY_FIELDS[moduleName])
      assert.ok(
        modules[moduleName].fields.some((field) => field.key === key),
        `${moduleName}: ${key}`,
      );
    assert.equal(relevantField(moduleName, "replacesId", {}), false);
  }
  assert.equal(
    relevantField("stock", "destinationId", { type: "Receipt" }),
    false,
  );
  assert.equal(
    primaryFieldKeys("stock", { type: "Transfer" }).has("destinationId"),
    true,
  );
  assert.equal(
    relevantField("resource-transfers", "staffId", { type: "Equipment" }),
    false,
  );
  assert.equal(
    primaryFieldKeys("equipment", { ownership: "Hired" }).has("dailyRate"),
    true,
  );
  assert.equal(
    primaryFieldKeys("documents", { supersedesId: "previous" }).has("revision"),
    true,
  );
});

test("Defaults preserve given values without inventing weather, recipients or dates", () => {
  const input = { name: "An existing value", code: "MANUAL-1", cost: 125.5 };
  const result = simpleInput("inventory", input, workspace);
  assert.equal(result.code, "MANUAL-1");
  assert.equal(result.cost, 125.5);
  assert.deepEqual(input, {
    name: "An existing value",
    code: "MANUAL-1",
    cost: 125.5,
  });
  assert.equal(simpleInput("daily-reports", {}, workspace).weather, undefined);
  assert.equal(simpleInput("equipment", {}, workspace).serviceDate, undefined);
  assert.equal(simpleInput("procurement", {}, workspace).dueDate, undefined);
  assert.equal(simpleInput("staff", {}, workspace).employmentType, undefined);
  assert.equal(
    simpleInput("documents", { supersedesId: "old" }, workspace).revision,
    undefined,
  );
  assert.equal(formDefaults("boq", workspace).code, undefined);
  assert.notEqual(
    simpleInput("inventory", {}, workspace).code,
    simpleInput("inventory", {}, workspace).code,
  );
});

test("All simplified moduleName workflows save and preserve existing data", async (t) => {
  await saveWorkspace(workspace);
  for (const member of [user, reviewer])
    await db()
      .prepare(
        "INSERT INTO users(id,name,email,role,password) VALUES(?,?,?,?,?)",
      )
      .run(member.id, member.name, member.email, member.role, "test-only");
  const site = await create(
    user,
    "sites",
    { name: "Site A", location: "North" },
    null,
  );
  const destination = await create(
    user,
    "sites",
    { name: "Site B", location: "South" },
    null,
  );
  const made = new Map<string, ERPRecord>([["sites", site]]);
  async function add(
    moduleName: (typeof moduleKeys)[number],
    data: Data,
    siteId: string | null = site.id,
  ) {
    const r = await create(user, moduleName, data, siteId);
    made.set(moduleName, r);
    return r;
  }
  async function approve(r: ERPRecord) {
    const submitted = await mutate(user, r.id, "submit", {
      version: r.version,
    });
    return mutate(reviewer, r.id, "approve", { version: submitted.version });
  }
  const work = await approve(
    await add("boq", { name: "Drainage", unit: "m", target: 100, rate: 250 }),
  );
  const material = await add(
    "inventory",
    { name: "Cement", unit: "bags" },
    null,
  );
  const employee = await approve(
    await add("staff", {
      name: "Worker",
      trade: "Carpenter",
      payBasis: "Daily",
      rate: 1000,
    }),
  );
  const equipment = await add("equipment", {
    name: "Mixer",
    ownership: "Owned",
  });
  const currentDate = today();
  const inputs: Partial<Record<(typeof moduleKeys)[number], Data>> = {
    "daily-reports": {
      date: currentDate,
      description: "Drainage work",
      lines: [{ workItemId: work.id, quantity: 1 }],
    },
    expenses: { date: currentDate, description: "Water", amount: 500 },
    advances: {
      date: currentDate,
      custodian: "Supervisor",
      description: "Site supplies",
      amount: 1000,
    },
    stock: {
      date: currentDate,
      type: "Receipt",
      itemId: material.id,
      quantity: 5,
    },
    attendance: {
      date: currentDate,
      staffId: employee.id,
      state: "Present",
      hours: 8,
    },
    procurement: {
      date: currentDate,
      vendor: "Supplier",
      description: "Cement",
      amount: 2500,
    },
    documents: {
      name: "Site drawing",
      category: modules.documents.fields.find((f) => f.key === "category")!
        .options![0],
    },
    budgets: { name: "Materials", amount: 5000 },
    vendors: { name: "Supplier", phone: "08012345678" },
    stores: { name: "Main store", location: "Site entrance" },
    "stock-counts": {
      date: currentDate,
      itemId: material.id,
      countedQuantity: 5,
    },
    norms: {
      name: "Cement norm",
      itemId: material.id,
      workItemId: work.id,
      quantity: 1,
    },
    targets: { date: currentDate, workItemId: work.id, quantity: 2 },
    "payroll-adjustments": {
      date: currentDate,
      staffId: employee.id,
      type: "Allowance",
      amount: 50,
      description: "Transport",
    },
    "resource-transfers": {
      date: currentDate,
      type: "Equipment",
      equipmentId: equipment.id,
      destinationId: destination.id,
    },
    tasks: {
      name: "Inspect drainage",
      assignedTo: reviewer.id,
      dueDate: currentDate,
    },
    requests: { date: currentDate, name: "Cement", quantity: 5, amount: 2500 },
  };
  for (const [moduleName, data] of Object.entries(inputs))
    await t.test(moduleName, async () => {
      const r = await add(
        moduleName as (typeof moduleKeys)[number],
        data!,
        moduleName === "vendors" ? null : site.id,
      );
      assert.ok(r.id);
      assert.equal(r.data.description, data!.description);
    });
  const attendance = made.get("attendance")!;
  await approve(attendance);
  await t.test("payroll", async () => {
    await add("payroll", { startDate: currentDate, endDate: currentDate });
  });
  assert.equal(
    made.size,
    moduleKeys.length,
    "Every moduleName was actually saved through the business layer",
  );
  await t.test(
    "A shorter update keeps historical fields and approval locks",
    async () => {
      const saved = await create(
        user,
        "vendors",
        {
          name: "Legacy supplier",
          phone: "08011111111",
          code: "OLD-SUP",
          category: "Materials",
          contact: "Existing contact",
          address: "Original address",
          terms: "30 days",
          state: "Active",
        },
        null,
      );
      const changed = await mutate(user, saved.id, "update", {
        version: saved.version,
        data: { name: "Updated supplier" },
      });
      for (const [key, value] of Object.entries(saved.data))
        if (key !== "name") assert.deepEqual(changed.data[key], value, key);
      assert.equal(changed.id, saved.id);
      assert.equal(changed.data.name, "Updated supplier");
      const before = await record(work.id);
      const revision = await mutate(user, work.id, "update", {
        version: before!.version,
        data: { name: "Revised drainage", reason: "Updated work description" },
      });
      assert.notEqual(revision.id, work.id);
      assert.equal((await record(work.id))!.data.name, "Drainage");
      assert.equal(revision.data.rate, 250);
      assert.equal(revision.data.target, 100);
      assert.ok((await records()).some((r) => r.id === saved.id));
    },
  );
});
