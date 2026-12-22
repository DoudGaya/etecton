import { createHash } from "node:crypto";
import {
  approved,
  scopeAllows,
  type Data,
  type ERPRecord,
  type ModuleKey,
  type User,
} from "./config";
import { db, record, records, writeRecord, insertRecord, audit } from "./db";
import { AppError } from "./auth";
import { getOperations } from "./operations-store";
import { inventoryPosition, issueValue, stockQuantity } from "./inventory-math";

export async function assertProjectOpen() {
  const config = await getOperations();
  if (["Completed", "Archived"].includes(config.projectStatus))
    throw new AppError(
      "This project is closed. An administrator must reopen it in Operations settings before records can change.",
      409,
    );
}
export function stockFingerprint(
  all: ERPRecord[],
  itemId: string,
  siteId: string,
  storeId?: unknown,
) {
  return createHash("sha256")
    .update(
      all
        .filter(
          (r) =>
            r.module === "stock" &&
            approved(r) &&
            r.data.itemId === itemId &&
            (r.siteId === siteId || r.data.destinationId === siteId) &&
            (!storeId ||
              r.data.storeId === storeId ||
              r.data.destinationStoreId === storeId),
        )
        .map((r) => `${r.id}:${r.version}`)
        .sort()
        .join("|"),
    )
    .digest("hex");
}
export async function prepareRecord(
  user: User,
  module: ModuleKey,
  data: Data,
  siteId: string | null,
  previous?: ERPRecord,
): Promise<Data> {
  const all = await records();
  let d = { ...data };
  if (module === "inventory") {
    const conversions = (d.conversions || []) as Data[];
    if (
      new Set(conversions.map((c) => String(c.unit).toLowerCase())).size !==
        conversions.length ||
      conversions.some((c) => c.unit === d.unit)
    )
      throw new AppError(
        "Conversion units must be unique and different from the base unit.",
      );
    if (
      previous &&
      previous.data.unit !== d.unit &&
      all.some(
        (r) =>
          r.module === "stock" && approved(r) && r.data.itemId === previous.id,
      )
    )
      throw new AppError(
        "A material's base unit cannot change after approved stock movements.",
      );
  }
  if (["stock", "stock-counts"].includes(module)) {
    const item = await record(String(d.itemId));
    if (!item || item.module !== "inventory")
      throw new AppError("Choose a catalog material.");
    if (module === "stock") {
      const unit = String(d.entryUnit || item.data.unit);
      const conversion =
        unit === item.data.unit
          ? 1
          : Number(
              ((item.data.conversions || []) as Data[]).find(
                (c) => c.unit === unit,
              )?.factor,
            );
      if (!Number.isFinite(conversion) || conversion <= 0)
        throw new AppError(
          "This entry unit has no approved conversion to the material's base unit.",
        );
      d = {
        ...d,
        entryUnit: unit,
        baseUnit: item.data.unit,
        conversionFactor: conversion,
        baseQuantity: Math.round(Number(d.quantity) * conversion * 1e6) / 1e6,
      };
      if (d.expiryDate && String(d.expiryDate) < String(d.date))
        throw new AppError("Expiry date must follow the movement date.");
      if (d.destinationStoreId && !d.destinationId)
        throw new AppError(
          "Choose the destination site for this store transfer.",
        );
    } else {
      const config = await getOperations();
      const position = inventoryPosition(
        item,
        siteId!,
        all,
        config.valuation,
        "9999-12-31",
        String(d.storeId || ""),
      );
      d = {
        ...d,
        expectedQuantity: position.quantity,
        variance:
          Math.round((Number(d.countedQuantity) - position.quantity) * 1e6) /
          1e6,
        countFingerprint: stockFingerprint(all, item.id, siteId!, d.storeId),
      };
    }
  }
  if (module === "tasks") {
    const owner = await db()
      .prepare("SELECT id,name,sites,active FROM users WHERE id=?")
      .get(String(d.assignedTo));
    if (!owner || !owner.active)
      throw new AppError("Choose an active task owner.");
    const sites = JSON.parse(String(owner.sites)) as string[];
    if (sites.length && !sites.includes(siteId!))
      throw new AppError("The task owner does not have access to this site.");
    d.assigneeName = String(owner.name);
    if (
      previous &&
      !["Admin", "Project manager", "Director"].includes(user.role)
    ) {
      if (previous.data.assignedTo !== user.id)
        throw new AppError("You can only update tasks assigned to you.", 403);
      for (const key of [
        "name",
        "assignedTo",
        "dueDate",
        "priority",
        "description",
      ])
        if (d[key] !== previous.data[key])
          throw new AppError(
            "Only a project manager can change the task's assignment or scope.",
            403,
          );
    }
    if (d.state === "Completed")
      d = { ...d, completedBy: user.id, completedAt: new Date().toISOString() };
  }
  if (module === "resource-transfers") {
    const resource = await record(
      String(d.type === "Staff" ? d.staffId : d.equipmentId),
    );
    if (
      !resource ||
      resource.module !== (d.type === "Staff" ? "staff" : "equipment") ||
      resource.siteId !== siteId
    )
      throw new AppError("Choose a resource assigned to the origin site.");
    if (
      d.destinationId === siteId ||
      !scopeAllows(user, String(d.destinationId))
    )
      throw new AppError(
        "Select a different destination site within your access.",
      );
    const destination = await record(String(d.destinationId));
    if (!destination || destination.module !== "sites")
      throw new AppError("Choose a destination site.");
    d = {
      ...d,
      resourceId: resource.id,
      resourceName: resource.data.name,
      destinationName: destination.data.name,
      resourceVersion: resource.version,
    };
  }
  if (module === "documents") {
    if (d.supersedesId) {
      const old = await record(String(d.supersedesId));
      if (
        !old ||
        old.module !== "documents" ||
        old.status !== "Approved" ||
        old.siteId !== siteId
      )
        throw new AppError(
          "Select an approved document at the same site to supersede.",
        );
      d.rootDocumentId = old.data.rootDocumentId || old.id;
      d.baseVersion = old.version;
    } else
      d.rootDocumentId = previous?.data.rootDocumentId || previous?.id || "";
    if (
      all.some(
        (r) =>
          r.id !== previous?.id &&
          r.module === "documents" &&
          String(r.data.rootDocumentId || r.id) === String(d.rootDocumentId) &&
          r.data.revision === d.revision,
      )
    )
      throw new AppError(
        "This revision label already exists in the document chain.",
      );
  }
  if (module === "attendance") {
    const employee = await record(String(d.staffId));
    if (employee) {
      d.staffName = employee.data.name;
      if (String(d.date) < String(employee.data.startDate))
        throw new AppError(
          "Attendance cannot precede the staff member's employment start.",
        );
      if (
        employee.data.endDate &&
        String(d.date) > String(employee.data.endDate)
      )
        throw new AppError("Attendance cannot follow the employment end date.");
    }
    if (d.checkIn && d.checkOut) {
      const toMinutes = (s: unknown) => {
        const [h, m] = String(s).split(":").map(Number);
        return h * 60 + m;
      };
      const duration = toMinutes(d.checkOut) - toMinutes(d.checkIn);
      if (duration < 0)
        throw new AppError(
          "Check-out must follow check-in. Record overnight work as separate dated shifts.",
        );
      if (Number(d.hours) + Number(d.overtime) > duration / 60 + 0.01)
        throw new AppError(
          "Worked hours exceed the recorded check-in/out interval.",
        );
    }
  }
  return d;
}
export async function validateOperationalApproval(user: User, r: ERPRecord) {
  const all = await records(),
    config = await getOperations();
  if (r.module === "stock") {
    const item = (await record(String(r.data.itemId)))!,
      q = stockQuantity(r);
    const incoming = ["Receipt", "Return", "Adjustment in"].includes(
      String(r.data.type),
    );
    const existing = all.filter(
      (x) =>
        x.module === "stock" &&
        approved(x) &&
        x.data.itemId === item.id &&
        (x.siteId === r.siteId || x.data.destinationId === r.siteId),
    );
    const latest = existing
      .map((x) => String(x.data.date))
      .sort()
      .at(-1);
    if (latest && String(r.data.date) < latest)
      throw new AppError(
        "This movement predates the latest approved movement. Correct later movements before posting a backdated stock transaction.",
        409,
      );
    if (
      r.data.storeId &&
      !incoming &&
      inventoryPosition(
        item,
        r.siteId!,
        all,
        config.valuation,
        "9999-12-31",
        String(r.data.storeId),
      ).quantity +
        0.000001 <
        q
    )
      throw new AppError("Insufficient stock in the selected store.");
    const cost = incoming
      ? Math.round(
          q *
            Number(
              r.data.unitCost === "" || r.data.unitCost === undefined
                ? item.data.cost
                : r.data.unitCost,
            ) *
            100,
        ) / 100
      : issueValue(
          item,
          r.siteId!,
          all,
          q,
          config.valuation,
          String(r.data.storeId || ""),
        );
    r.data = {
      ...r.data,
      approvedUnitCost: q ? cost / q : 0,
      stockValue: cost,
      valuationMethod: config.valuation,
    };
  }
  if (r.module === "stock-counts") {
    if (
      r.data.countFingerprint !==
      stockFingerprint(all, String(r.data.itemId), r.siteId!, r.data.storeId)
    )
      throw new AppError(
        "Stock changed after this count was captured. Return the count and recheck the physical quantity.",
        409,
      );
  }
  if (
    r.module === "norms" &&
    all.some(
      (x) =>
        x.id !== r.id &&
        x.module === "norms" &&
        approved(x) &&
        x.siteId === r.siteId &&
        x.data.itemId === r.data.itemId &&
        x.data.workItemId === r.data.workItemId,
    )
  )
    throw new AppError(
      "An approved norm already exists for this material and work item. Reverse it before replacing the baseline.",
    );
  if (r.module === "targets") {
    const boq = (await record(String(r.data.workItemId)))!;
    const planned = all
      .filter(
        (x) =>
          x.module === "targets" && approved(x) && x.data.workItemId === boq.id,
      )
      .reduce((n, x) => n + Number(x.data.quantity), 0);
    if (planned + Number(r.data.quantity) > Number(boq.data.target))
      throw new AppError("Dated targets exceed the approved BOQ quantity.");
  }
  if (
    r.module === "staff" &&
    !(
      ["Admin", "HR officer", "Director"].includes(user.role) ||
      user.permissions.staff?.includes("approve")
    )
  )
    throw new AppError(
      "Staff changes require an authorized HR reviewer or director.",
      403,
    );
  if (r.module === "documents" && r.data.supersedesId) {
    const old = await record(String(r.data.supersedesId));
    if (!old || old.status !== "Approved" || old.version !== r.data.baseVersion)
      throw new AppError(
        "The source document changed. Create a revision from the current approved document.",
        409,
      );
  }
  if (r.module === "resource-transfers") {
    const resource = await record(String(r.data.resourceId));
    if (
      !resource ||
      resource.siteId !== r.siteId ||
      resource.version !== r.data.resourceVersion
    )
      throw new AppError(
        "This resource's assignment changed. Return and recreate the transfer.",
        409,
      );
  }
  if (r.module === "payroll-adjustments" && r.data.advanceId) {
    const advance = await record(String(r.data.advanceId));
    if (
      !advance ||
      advance.status !== "Paid" ||
      advance.data.staffId !== r.data.staffId ||
      r.data.type !== "Advance repayment"
    )
      throw new AppError(
        "Advance repayment must reference a paid advance for the same staff member.",
      );
    const retired = all
      .filter(
        (x) =>
          approved(x) &&
          x.data.advanceId === advance.id &&
          ["expenses", "payroll-adjustments"].includes(x.module),
      )
      .reduce((n, x) => n + Number(x.data.amount), 0);
    if (retired + Number(r.data.amount) > Number(advance.data.amount))
      throw new AppError(
        "Advance retirement and repayments exceed the paid advance.",
      );
  }
}
export async function finalizeOperationalApproval(user: User, r: ERPRecord) {
  if (r.module === "stock-counts" && Number(r.data.variance) !== 0) {
    const generated = await insertRecord(
      "stock",
      {
        date: r.data.date,
        itemId: r.data.itemId,
        storeId: r.data.storeId || "",
        type: Number(r.data.variance) > 0 ? "Adjustment in" : "Adjustment out",
        quantity: Math.abs(Number(r.data.variance)),
        baseQuantity: Math.abs(Number(r.data.variance)),
        description: `Physical count reconciliation: ${r.reference}`,
        sourceCountId: r.id,
        approvedBy: user.id,
        approvedAt: new Date().toISOString(),
      },
      r.siteId,
      r.createdBy,
      "Approved",
    );
    r.data.adjustmentId = generated.id;
    await audit(user.id, "Stock count reconciled", "stock", generated.id, {
      countId: r.id,
      variance: r.data.variance,
    });
  }
  if (r.module === "resource-transfers") {
    const resource = (await record(String(r.data.resourceId)))!;
    await writeRecord({
      ...resource,
      siteId: String(r.data.destinationId),
      data: {
        ...resource.data,
        assignmentHistory: [
          ...((resource.data.assignmentHistory || []) as Data[]),
          {
            from: r.siteId,
            to: r.data.destinationId,
            date: r.data.date,
            reference: r.reference,
            transferId: r.id,
            approvedBy: user.id,
          },
        ],
      },
    });
    await audit(user.id, "Resource assigned", resource.module, resource.id, {
      from: r.siteId,
      to: r.data.destinationId,
      transferId: r.id,
    });
  }
  if (r.module === "documents" && r.data.supersedesId) {
    const old = (await record(String(r.data.supersedesId)))!;
    await writeRecord({
      ...old,
      status: "Archived",
      data: { ...old.data, supersededBy: r.id },
    });
  }
}
export async function reverseOperationalEffects(
  user: User,
  r: ERPRecord,
  reason: string,
) {
  const all = await records();
  if (r.module === "stock" && r.data.sourceCountId)
    throw new AppError(
      "Reverse the source stock count to reverse its reconciliation movement.",
    );
  if (r.module === "stock") {
    const item = (await record(String(r.data.itemId)))!;
    const config = await getOperations();
    if (
      config.valuation !== "Standard" &&
      all.some(
        (x) =>
          x.id !== r.id &&
          x.module === "stock" &&
          approved(x) &&
          x.data.itemId === r.data.itemId &&
          (x.siteId === r.siteId ||
            x.data.destinationId === r.siteId ||
            x.siteId === r.data.destinationId) &&
          (String(x.data.date) > String(r.data.date) ||
            (x.data.date === r.data.date && x.createdAt > r.createdAt)),
      )
    )
      throw new AppError(
        "Reverse later stock movements first to preserve the valuation sequence.",
      );
    for (const [site, store] of [
      [r.siteId, r.data.storeId],
      [r.data.destinationId, r.data.destinationStoreId],
    ]) {
      if (
        site &&
        store &&
        inventoryPosition(
          item,
          String(site),
          all.filter((x) => x.id !== r.id),
          "Standard",
          "9999-12-31",
          String(store),
        ).quantity < -0.000001
      )
        throw new AppError(
          "Reversing this movement would create negative stock in its store.",
        );
    }
  }
  if (r.module === "stock-counts" && r.data.adjustmentId) {
    const adjustment = await record(String(r.data.adjustmentId));
    if (adjustment && approved(adjustment)) {
      const item = (await record(String(adjustment.data.itemId)))!;
      const remaining = all.filter((x) => x.id !== adjustment.id);
      if (
        inventoryPosition(
          item,
          r.siteId!,
          remaining,
          "Standard",
          "9999-12-31",
          String(r.data.storeId || ""),
        ).quantity < -0.000001
      )
        throw new AppError(
          "Reversing the count would create negative stock. Reverse dependent issues first.",
        );
      await writeRecord({
        ...adjustment,
        status: "Reversed",
        data: {
          ...adjustment.data,
          reversalReason: reason,
          reversedBy: user.id,
          reversedAt: new Date().toISOString(),
        },
      });
      await audit(
        user.id,
        "Count reconciliation reversed",
        "stock",
        adjustment.id,
        { countId: r.id, reason },
      );
    }
  }
  if (r.module === "resource-transfers") {
    const resource = (await record(String(r.data.resourceId)))!;
    const history = (resource.data.assignmentHistory || []) as Data[];
    if (
      resource.siteId !== r.data.destinationId ||
      history.at(-1)?.transferId !== r.id
    )
      throw new AppError(
        "Reverse later transfers before reversing this assignment.",
      );
    await writeRecord({
      ...resource,
      siteId: r.siteId,
      data: { ...resource.data, assignmentHistory: history.slice(0, -1) },
    });
  }
  if (r.module === "documents" && r.data.supersededBy)
    throw new AppError("Reverse the latest document revision first.");
  if (r.module === "documents" && r.data.supersedesId) {
    const old = (await record(String(r.data.supersedesId)))!;
    const data = { ...old.data };
    delete data.supersededBy;
    await writeRecord({ ...old, status: "Approved", data });
  }
  if (
    r.module === "payroll-adjustments" &&
    all.some(
      (p) =>
        p.module === "payroll" &&
        approved(p) &&
        ((p.data.lines || []) as Data[]).some((l) =>
          ((l.adjustmentIds || []) as string[]).includes(r.id),
        ),
    )
  )
    throw new AppError(
      "This adjustment is locked by approved payroll. Reverse that payroll first.",
    );
}
