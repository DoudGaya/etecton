import type { Data, ERPRecord, ModuleKey } from "./config";

/** Every module has an explicit everyday form; the full record schema is retained. */
export const PRIMARY_FIELDS: Record<ModuleKey, string[]> = {
  sites: ["name", "location"],
  boq: ["name", "unit", "target", "rate"],
  "daily-reports": ["date", "description"],
  expenses: ["date", "description", "amount"],
  advances: ["date", "custodian", "description", "amount"],
  inventory: ["name", "unit"],
  stock: ["date", "type", "itemId", "quantity", "storeId"],
  staff: ["name", "trade", "phone", "payBasis", "rate"],
  attendance: ["date", "staffId", "state", "hours"],
  payroll: ["startDate", "endDate", "workingDays"],
  procurement: ["date", "vendor", "description", "amount"],
  equipment: ["name", "ownership"],
  documents: ["name", "category", "description"],
  budgets: ["name", "amount"],
  vendors: ["name", "phone"],
  stores: ["name", "location"],
  "stock-counts": ["date", "itemId", "storeId", "countedQuantity"],
  norms: ["name", "itemId", "workItemId", "quantity"],
  targets: ["date", "workItemId", "quantity"],
  "payroll-adjustments": ["date", "staffId", "type", "amount", "description"],
  "resource-transfers": ["date", "type", "destinationId"],
  tasks: ["name", "assignedTo", "dueDate"],
  requests: ["date", "name", "quantity", "amount"],
};

// Optional means genuinely optional in the API, not merely hidden on the screen.
export const OPTIONAL_FIELDS: Partial<Record<ModuleKey, string[]>> = {
  sites: ["lead"],
  "daily-reports": ["weather"],
  inventory: ["category"],
  staff: ["employmentType"],
  stock: ["description"],
  procurement: ["dueDate"],
  equipment: ["operator", "serviceDate"],
  documents: ["description"],
  budgets: ["category"],
  vendors: ["category", "contact"],
  stores: ["lead"],
  "stock-counts": ["description"],
  norms: ["description"],
  targets: ["description"],
  "resource-transfers": ["description"],
  tasks: ["description"],
  requests: ["category", "dueDate", "description"],
};
export const AUTOMATIC_FIELDS = new Set(["code", "staffNumber"]);

export const FORM_HELP: Record<ModuleKey, string> = {
  sites:
    "Give this site a name and location. Add a supervisor or other details when needed.",
  boq: "Add the work, its target quantity and unit rate. Codes are generated for you.",
  "daily-reports": "Describe today's work, then add the quantities completed.",
  expenses: "Record what was spent. Totals are calculated for you.",
  advances: "Record who received the money, how much, and what it is for.",
  inventory:
    "Add a material and the unit you count it in. Pricing and reorder settings can be added later.",
  stock:
    "Choose the material and record how much came in, went out, or moved between sites.",
  staff:
    "Add the person's name, work and agreed pay. Other employment details are optional.",
  attendance:
    "Choose the person and date, then confirm attendance and hours worked.",
  payroll:
    "Choose the pay period. The calculation uses approved attendance and saved pay rates.",
  procurement:
    "Record the supplier, what you are ordering, and the agreed amount.",
  equipment: "Add the equipment and whether it is owned or hired.",
  documents: "Name the document. Attach a file or add a note if you need one.",
  budgets: "Name the budget line and enter its allocation.",
  vendors: "Add the supplier's name and a phone number if available.",
  stores: "Name the store and where it is located.",
  "stock-counts": "Choose a material and enter the quantity you counted.",
  norms:
    "Choose the work and the amount of material normally needed for one unit.",
  targets: "Set the work and quantity planned for this date.",
  "payroll-adjustments": "Record the person, the adjustment and the reason.",
  "resource-transfers":
    "Choose the person or equipment and the site they are moving to.",
  tasks: "Describe the task, choose who will do it, and set a due date.",
  requests: "Name what you need, the quantity and its estimated cost.",
};

export function primaryFieldKeys(
  module: ModuleKey,
  values: Data,
  existing?: ERPRecord,
): Set<string> {
  const keys = new Set(PRIMARY_FIELDS[module]);
  if (module === "documents" && values.supersedesId) keys.add("revision");
  if (module === "stock" && values.type === "Transfer") {
    keys.add("destinationId");
    keys.add("destinationStoreId");
  }
  if (module === "resource-transfers")
    keys.add(values.type === "Equipment" ? "equipmentId" : "staffId");
  if (module === "equipment" && values.ownership === "Hired")
    keys.add("dailyRate");
  if (module === "payroll-adjustments" && values.type === "Advance repayment")
    keys.add("advanceId");
  if (existing && ["Approved", "Paid"].includes(existing.status)) {
    if (["boq", "budgets"].includes(module)) keys.add("reason");
    if (module === "staff") keys.add("changeReason");
  }
  return keys;
}

export function relevantField(
  module: ModuleKey,
  key: string,
  values: Data,
): boolean {
  if (key === "replacesId") return false;
  if (
    module === "stock" &&
    ["destinationId", "destinationStoreId"].includes(key)
  )
    return values.type === "Transfer";
  if (
    module === "resource-transfers" &&
    ["staffId", "equipmentId"].includes(key)
  )
    return key === (values.type === "Equipment" ? "equipmentId" : "staffId");
  if (module === "payroll-adjustments" && key === "advanceId")
    return values.type === "Advance repayment";
  return true;
}
