import { OPTIONAL_FIELDS } from "./form-layout";
import { SCREEN_TITLES, SIMPLE_COLUMNS } from "./screen-layout";

export const roles = [
  "Admin",
  "Project manager",
  "Site engineer",
  "Quantity surveyor",
  "Storekeeper",
  "Finance officer",
  "HR officer",
  "Director",
  "Viewer",
] as const;
export type Role = (typeof roles)[number];
export const moduleKeys = [
  "sites",
  "boq",
  "daily-reports",
  "expenses",
  "advances",
  "inventory",
  "stock",
  "staff",
  "attendance",
  "payroll",
  "procurement",
  "equipment",
  "documents",
  "budgets",
  "vendors",
  "stores",
  "stock-counts",
  "norms",
  "targets",
  "payroll-adjustments",
  "resource-transfers",
  "tasks",
  "requests",
] as const;
export type ModuleKey = (typeof moduleKeys)[number];
export type Action =
  | "view"
  | "create"
  | "edit"
  | "submit"
  | "approve"
  | "pay"
  | "export"
  | "delete";
export type Status =
  | "Draft"
  | "Submitted"
  | "Approved"
  | "Rejected"
  | "Paid"
  | "Reversed"
  | "Archived";
export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  sites: string[];
  active: boolean;
  mfa: boolean;
  permissions: Partial<Record<ModuleKey, Action[]>>;
  approvalLimit: number;
  mustChangePassword: boolean;
}
export type Data = Record<string, unknown>;
export interface ERPRecord {
  id: string;
  module: ModuleKey;
  reference: string;
  siteId: string | null;
  status: Status;
  data: Data;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  version: number;
  deleted: boolean;
  comment?: string;
}
export interface Workspace {
  company: string;
  project: string;
  reference: string;
  client: string;
  location: string;
  budget: number;
  startDate: string;
  endDate: string;
  currency: string;
  timezone: string;
  allowSelfApproval: boolean;
  selfApprovalReason: string;
  requireMfa: boolean;
  approvalThreshold: number;
  directorThreshold: number;
}
export interface Audit {
  id: string;
  actor: string;
  action: string;
  module: string;
  recordId: string;
  detail: string;
  createdAt: string;
}
export interface Snapshot {
  user: User;
  workspace: Workspace;
  records: ERPRecord[];
  users: User[];
  audit: Audit[];
  members?: Pick<User, "id" | "name" | "role">[];
  notifications: {
    id: string;
    title: string;
    body: string;
    module: string;
    read: boolean;
    createdAt: string;
  }[];
}
export type Field = {
  key: string;
  label: string;
  type?:
    | "text"
    | "textarea"
    | "number"
    | "date"
    | "select"
    | "email"
    | "password"
    | "time";
  required?: boolean;
  options?: string[];
  source?: ModuleKey | "users";
  min?: number;
  hint?: string;
};
export interface ModuleConfig {
  title: string;
  singular: string;
  description: string;
  group: string;
  fields: Field[];
  columns: {
    key: string;
    label: string;
    format?: "money" | "date" | "number" | "site" | "staff" | "boq" | "item";
  }[];
  approval?: boolean;
}
const field = (
  key: string,
  label: string,
  type: Field["type"] = "text",
  extra: Partial<Field> = {},
): Field => ({ key, label, type, required: true, ...extra });
const date = field("date", "Date", "date");
const description = field("description", "Description", "textarea");
export const categories = [
  "Materials",
  "Labor",
  "Fuel",
  "Transport",
  "Equipment",
  "Accommodation",
  "Utilities",
  "Permits",
  "Safety",
  "Subcontractors",
  "Miscellaneous",
];
export const modules: Record<ModuleKey, ModuleConfig> = {
  sites: {
    title: "Sites & work fronts",
    singular: "site",
    description: "Every work front, connected to the bigger picture.",
    group: "Project",
    fields: [
      field("name", "Site name"),
      field("location", "Address / location"),
      field("lead", "Site lead"),
      field("section", "Section / chainage", "text", { required: false }),
      field("startDate", "Opening date", "date"),
      field("state", "Operational status", "select", {
        options: ["Active", "Planned", "On hold", "Completed"],
      }),
    ],
    columns: [
      { key: "name", label: "Site" },
      { key: "location", label: "Location" },
      { key: "lead", label: "Site lead" },
      { key: "section", label: "Section" },
      { key: "state", label: "Operations" },
    ],
  },
  boq: {
    title: "BOQ & work items",
    singular: "work item",
    description: "Your approved scope. A clear measure of what comes next.",
    group: "Project",
    approval: true,
    fields: [
      field("code", "Item code"),
      field("name", "Work item"),
      field("package", "Work package"),
      field("unit", "Unit", "select", {
        options: [
          "m",
          "m²",
          "m³",
          "kg",
          "tonnes",
          "bags",
          "units",
          "hours",
          "days",
        ],
      }),
      field("target", "Target quantity", "number", { min: 0.001 }),
      field("rate", "Unit rate (₦)", "number", { min: 0 }),
      field("startDate", "Planned start", "date"),
      field("endDate", "Planned finish", "date"),
      field("reason", "Baseline / revision reason", "textarea"),
    ],
    columns: [
      { key: "code", label: "Code" },
      { key: "name", label: "Work item" },
      { key: "target", label: "Target", format: "number" },
      { key: "unit", label: "Unit" },
      { key: "rate", label: "Unit rate", format: "money" },
    ],
  },
  "daily-reports": {
    title: "Daily reports",
    singular: "daily report",
    description: "A complete record of the day, from the people on site.",
    group: "Project",
    approval: true,
    fields: [
      date,
      field("shift", "Shift", "select", { options: ["Day", "Night"] }),
      field("weather", "Weather", "select", {
        options: ["Clear", "Cloudy", "Light rain", "Heavy rain"],
      }),
      description,
      field("crew", "Crew / labor summary", "text", { required: false }),
      field("equipment", "Equipment & hours", "text", { required: false }),
      field("materials", "Materials used / stock references", "textarea", {
        required: false,
      }),
      field("safety", "Safety, inspections & visitors", "textarea", {
        required: false,
      }),
      field("blockers", "Delays / blockers", "textarea", { required: false }),
      field("overrideReason", "Exception / overrun reason", "textarea", {
        required: false,
      }),
    ],
    columns: [
      { key: "date", label: "Report date", format: "date" },
      { key: "siteId", label: "Site", format: "site" },
      { key: "description", label: "Work performed" },
      { key: "weather", label: "Weather" },
    ],
  },
  expenses: {
    title: "Expenses",
    singular: "expense",
    description:
      "A simple record of daily spending, with totals calculated for you.",
    group: "Finance",
    approval: true,
    fields: [
      date,
      description,
      field("category", "Category", "select", {
        options: categories,
        required: false,
      }),
      field("vendor", "Paid to", "text", { required: false }),
      field("amount", "Amount (₦)", "number", { min: 0.01 }),
      field("paymentMethod", "Payment method", "select", {
        options: ["Bank transfer", "Cash", "Card", "Mobile money"],
        required: false,
      }),
      field("workItemId", "BOQ work item", "select", {
        source: "boq",
        required: false,
      }),
      field("costCodeId", "Budget cost code", "select", {
        source: "budgets",
        required: false,
      }),
      field("purchaseOrderId", "Purchase order", "select", {
        source: "procurement",
        required: false,
      }),
      field("advanceId", "Retire against cash advance", "select", {
        source: "advances",
        required: false,
      }),
      field("notes", "Notes", "textarea", { required: false }),
    ],
    columns: [
      { key: "description", label: "Expense" },
      { key: "date", label: "Date", format: "date" },
      { key: "amount", label: "Amount", format: "money" },
    ],
  },
  advances: {
    title: "Cash advances",
    singular: "advance",
    description:
      "Track funds issued, receipts retired, and outstanding balances.",
    group: "Finance",
    approval: true,
    fields: [
      date,
      field("custodian", "Staff / custodian"),
      description,
      field("staffId", "Staff custodian", "select", {
        source: "staff",
        required: false,
      }),
      field("amount", "Advance amount (₦)", "number", { min: 0.01 }),
    ],
    columns: [
      { key: "custodian", label: "Custodian" },
      { key: "description", label: "Purpose" },
      { key: "date", label: "Date", format: "date" },
      { key: "amount", label: "Advance", format: "money" },
    ],
  },
  inventory: {
    title: "Material catalog",
    singular: "material",
    description: "Know what you have, where it is, and when to reorder.",
    group: "Resources",
    fields: [
      field("code", "Material code"),
      field("name", "Material name"),
      field("category", "Category", "select", {
        options: [
          "Cement & concrete",
          "Steel",
          "Aggregates",
          "Fuel",
          "Tools",
          "Safety",
          "Other",
        ],
      }),
      field("unit", "Base unit", "select", {
        options: ["bags", "kg", "tonnes", "m³", "liters", "units", "m"],
      }),
      field("reorderLevel", "Reorder level", "number", { min: 0 }),
      field("cost", "Standard unit cost (₦)", "number", { min: 0 }),
      field("supplier", "Preferred supplier", "text", { required: false }),
      field("storage", "Storage requirements", "text", { required: false }),
      field("usageNorm", "Consumption norm per work unit", "number", {
        required: false,
        min: 0,
      }),
    ],
    columns: [
      { key: "code", label: "Code" },
      { key: "name", label: "Material" },
      { key: "unit", label: "Unit" },
      { key: "reorderLevel", label: "Reorder at", format: "number" },
      { key: "cost", label: "Standard cost", format: "money" },
    ],
  },
  stock: {
    title: "Stock movements",
    singular: "stock movement",
    description:
      "Receipts, issues, returns, and transfers. A full chain of custody.",
    group: "Resources",
    approval: true,
    fields: [
      date,
      field("itemId", "Material", "select", { source: "inventory" }),
      field("type", "Movement type", "select", {
        options: [
          "Receipt",
          "Issue",
          "Return",
          "Transfer",
          "Adjustment in",
          "Adjustment out",
          "Damage",
        ],
      }),
      field("quantity", "Quantity", "number", { min: 0.001 }),
      field("entryUnit", "Entry unit", "text", {
        required: false,
        hint: "Base unit or a configured conversion unit",
      }),
      field("unitCost", "Receipt unit cost (₦, base unit)", "number", {
        min: 0,
        required: false,
      }),
      field("storeId", "Store", "select", {
        source: "stores",
        required: false,
      }),
      field("destinationStoreId", "Destination store", "select", {
        source: "stores",
        required: false,
      }),
      field("batch", "Batch / lot", "text", { required: false }),
      field("expiryDate", "Expiry date", "date", { required: false }),
      field("consumptionDate", "Consumption date", "date", { required: false }),
      field("dailyReportId", "Daily report", "select", {
        source: "daily-reports",
        required: false,
      }),
      field("destinationId", "Transfer destination", "select", {
        source: "sites",
        required: false,
      }),
      field("workItemId", "BOQ work item", "select", {
        source: "boq",
        required: false,
      }),
      field("crew", "Crew / recipient / supplier", "text", { required: false }),
      field("purchaseOrderId", "Purchase order (receipts)", "select", {
        source: "procurement",
        required: false,
      }),
      field("deliveryNote", "Delivery note / count reference", "text", {
        required: false,
      }),
      description,
    ],
    columns: [
      { key: "itemId", label: "Material", format: "item" },
      { key: "type", label: "Movement" },
      { key: "siteId", label: "Site", format: "site" },
      { key: "quantity", label: "Quantity", format: "number" },
      { key: "date", label: "Date", format: "date" },
    ],
  },
  staff: {
    title: "People & staff IDs",
    singular: "team member",
    description: "The people behind your progress, all in one place.",
    group: "People",
    approval: true,
    fields: [
      field("staffNumber", "Staff number"),
      field("name", "Full name"),
      field("trade", "Job title / trade"),
      field("phone", "Phone", "text", { required: false }),
      field("email", "Email", "email", { required: false }),
      field("emergencyContact", "Emergency contact (restricted)", "text", {
        required: false,
      }),
      field("employmentType", "Employment type", "select", {
        options: ["Permanent", "Contract", "Casual", "Subcontractor"],
      }),
      field("startDate", "Start date", "date"),
      field("endDate", "Employment end date", "date", { required: false }),
      field("payBasis", "Pay basis", "select", {
        options: ["Daily", "Hourly", "Monthly", "Piece rate", "Crew"],
      }),
      field("rate", "Pay rate (₦)", "number", { min: 0 }),
      field("rateEffective", "Rate effective from", "date"),
      field("changeReason", "Reason for profile change", "textarea", {
        required: false,
      }),
      field("state", "Staff status", "select", {
        options: ["Active", "On leave", "Inactive"],
      }),
    ],
    columns: [
      { key: "name", label: "Name" },
      { key: "staffNumber", label: "Staff ID" },
      { key: "trade", label: "Role / trade" },
      { key: "siteId", label: "Site", format: "site" },
      { key: "state", label: "Employment" },
    ],
  },
  attendance: {
    title: "Attendance",
    singular: "attendance record",
    description:
      "A reliable daily roll call. The foundation of accurate payroll.",
    group: "People",
    approval: true,
    fields: [
      date,
      field("staffId", "Staff member", "select", { source: "staff" }),
      field("state", "Attendance", "select", {
        options: [
          "Present",
          "Absent",
          "Half-day",
          "Leave",
          "Rest day",
          "Off-site",
        ],
      }),
      field("checkIn", "Check-in", "time", { required: false }),
      field("checkOut", "Check-out", "time", { required: false }),
      field("hours", "Regular hours", "number", { min: 0 }),
      field("overtime", "Overtime hours", "number", { min: 0 }),
      field("units", "Piece / task units completed", "number", {
        min: 0,
        required: false,
      }),
      field("notes", "Correction reason / notes", "textarea", {
        required: false,
      }),
    ],
    columns: [
      { key: "staffId", label: "Staff member", format: "staff" },
      { key: "date", label: "Date", format: "date" },
      { key: "state", label: "Attendance" },
      { key: "hours", label: "Hours", format: "number" },
      { key: "overtime", label: "Overtime", format: "number" },
    ],
  },
  payroll: {
    title: "Payroll",
    singular: "payroll run",
    description:
      "From approved attendance to a reconciled, reviewable payroll.",
    group: "People",
    approval: true,
    fields: [
      field("name", "Payroll period name"),
      field("startDate", "Period start", "date"),
      field("endDate", "Period end", "date"),
      field("workingDays", "Scheduled days in salary month", "number", {
        min: 1,
      }),
      field("overtimeMultiplier", "Overtime multiplier", "number", { min: 1 }),
      field("notes", "Notes", "textarea", { required: false }),
    ],
    columns: [
      { key: "name", label: "Payroll period" },
      { key: "startDate", label: "From", format: "date" },
      { key: "endDate", label: "To", format: "date" },
      { key: "headcount", label: "Employees", format: "number" },
      { key: "total", label: "Net payroll", format: "money" },
    ],
  },
  procurement: {
    title: "Procurement",
    singular: "purchase order",
    description: "Plan purchases and keep committed costs in view.",
    group: "Finance",
    approval: true,
    fields: [
      date,
      field("vendor", "Supplier"),
      field("requestId", "Approved purchase request", "select", {
        source: "requests",
        required: false,
      }),
      field("category", "Cost category", "select", {
        options: categories,
        required: false,
      }),
      field("costCodeId", "Budget cost code", "select", {
        source: "budgets",
        required: false,
      }),
      description,
      field("amount", "Order value (₦)", "number", { min: 0.01 }),
      field("dueDate", "Expected delivery", "date"),
      field("itemId", "Material", "select", {
        source: "inventory",
        required: false,
      }),
      field("quantity", "Quantity ordered", "number", {
        required: false,
        min: 0.001,
      }),
      field("notes", "Terms / notes", "textarea", { required: false }),
    ],
    columns: [
      { key: "vendor", label: "Supplier" },
      { key: "description", label: "Purchase order" },
      { key: "dueDate", label: "Expected delivery", format: "date" },
      { key: "amount", label: "Committed", format: "money" },
    ],
  },
  equipment: {
    title: "Equipment & plant",
    singular: "equipment item",
    description: "Manage the equipment that keeps your site moving.",
    group: "Resources",
    fields: [
      field("code", "Asset code"),
      field("name", "Equipment name"),
      field("ownership", "Ownership", "select", {
        options: ["Owned", "Hired"],
      }),
      field("operator", "Operator / custodian"),
      field("dailyRate", "Daily hire rate (₦)", "number", { min: 0 }),
      field("serviceDate", "Next service", "date"),
      field("state", "Operational status", "select", {
        options: ["Available", "In use", "Maintenance", "Off-hired"],
      }),
      field("notes", "Hours / service notes", "textarea", { required: false }),
    ],
    columns: [
      { key: "name", label: "Equipment" },
      { key: "code", label: "Asset code" },
      { key: "operator", label: "Operator" },
      { key: "state", label: "Condition" },
      { key: "serviceDate", label: "Next service", format: "date" },
    ],
  },
  documents: {
    title: "Documents",
    singular: "document",
    description: "Drawings, contracts, and site records, in the right hands.",
    group: "Project",
    approval: true,
    fields: [
      field("name", "Document title"),
      field("category", "Document category", "select", {
        options: [
          "Drawing",
          "Contract",
          "BOQ",
          "Safety",
          "Quality",
          "Report",
          "Other",
        ],
      }),
      field("revision", "Revision"),
      field("supersedesId", "Supersedes document", "select", {
        source: "documents",
        required: false,
      }),
      description,
      field("shared", "Share with viewers", "select", {
        options: ["Internal", "Shared"],
      }),
    ],
    columns: [
      { key: "name", label: "Document" },
      { key: "category", label: "Category" },
      { key: "revision", label: "Revision" },
      { key: "shared", label: "Visibility" },
    ],
  },
  budgets: {
    title: "Budgets & cost codes",
    singular: "budget line",
    description:
      "Approved allocations, commitments, and actual costs in one view.",
    group: "Finance",
    approval: true,
    fields: [
      field("code", "Cost code"),
      field("name", "Budget line"),
      field("category", "Cost category", "select", { options: categories }),
      field("amount", "Approved allocation (₦)", "number", { min: 0.01 }),
      field("reason", "Allocation / revision reason", "textarea"),
    ],
    columns: [
      { key: "code", label: "Cost code" },
      { key: "name", label: "Budget line" },
      { key: "category", label: "Category" },
      { key: "amount", label: "Allocation", format: "money" },
    ],
  },
  vendors: {
    title: "Suppliers & vendors",
    singular: "supplier",
    description:
      "Keep your supply chain contacts and payment references organized.",
    group: "Finance",
    fields: [
      field("code", "Supplier code"),
      field("name", "Supplier / vendor name"),
      field("category", "Supply category", "select", { options: categories }),
      field("contact", "Contact person"),
      field("phone", "Phone", "text", { required: false }),
      field("email", "Email", "email", { required: false }),
      field("address", "Address", "textarea", { required: false }),
      field("terms", "Payment terms", "text", { required: false }),
      field("state", "Supplier status", "select", {
        options: ["Active", "Inactive"],
      }),
    ],
    columns: [
      { key: "code", label: "Code" },
      { key: "name", label: "Supplier" },
      { key: "category", label: "Category" },
      { key: "contact", label: "Contact" },
      { key: "phone", label: "Phone" },
    ],
  },
  stores: {
    title: "Stores & locations",
    singular: "store",
    description: "Physical stores and accountable material custodians.",
    group: "Resources",
    fields: [
      field("name", "Store name"),
      field("location", "Location"),
      field("lead", "Store custodian"),
      field("state", "Status", "select", { options: ["Active", "Inactive"] }),
    ],
    columns: [
      { key: "name", label: "Store" },
      { key: "siteId", label: "Site", format: "site" },
      { key: "location", label: "Location" },
      { key: "lead", label: "Custodian" },
    ],
  },
  "stock-counts": {
    title: "Stock counts",
    singular: "stock count",
    description:
      "Reconcile a physical count through an approved, traceable adjustment.",
    group: "Resources",
    approval: true,
    fields: [
      date,
      field("itemId", "Material", "select", { source: "inventory" }),
      field("storeId", "Store", "select", {
        source: "stores",
        required: false,
      }),
      field("countedQuantity", "Counted quantity (base unit)", "number", {
        min: 0,
      }),
      description,
    ],
    columns: [
      { key: "itemId", label: "Material", format: "item" },
      { key: "countedQuantity", label: "Counted", format: "number" },
      { key: "expectedQuantity", label: "Book balance", format: "number" },
      { key: "variance", label: "Variance", format: "number" },
      { key: "date", label: "Count date", format: "date" },
    ],
  },
  norms: {
    title: "Material usage norms",
    singular: "usage norm",
    description:
      "Compare consumption and delivery against an approved material baseline.",
    group: "Resources",
    approval: true,
    fields: [
      field("name", "Norm name"),
      field("itemId", "Material", "select", { source: "inventory" }),
      field("workItemId", "BOQ work item", "select", { source: "boq" }),
      field("quantity", "Base material units per work unit", "number", {
        min: 0.000001,
      }),
      field("tolerance", "Allowed variance (%)", "number", { min: 0 }),
      description,
    ],
    columns: [
      { key: "name", label: "Baseline" },
      { key: "itemId", label: "Material", format: "item" },
      { key: "workItemId", label: "Work item", format: "boq" },
      { key: "quantity", label: "Norm", format: "number" },
      { key: "tolerance", label: "Tolerance %", format: "number" },
    ],
  },
  targets: {
    title: "Production targets",
    singular: "production target",
    description:
      "Approved, dated production plans for a meaningful planned-versus-actual comparison.",
    group: "Project",
    approval: true,
    fields: [
      date,
      field("workItemId", "BOQ work item", "select", { source: "boq" }),
      field("quantity", "Planned production quantity", "number", {
        min: 0.001,
      }),
      description,
    ],
    columns: [
      { key: "date", label: "Plan date", format: "date" },
      { key: "workItemId", label: "Work item", format: "boq" },
      { key: "quantity", label: "Planned quantity", format: "number" },
      { key: "description", label: "Plan notes" },
    ],
  },
  "payroll-adjustments": {
    title: "Payroll adjustments",
    singular: "payroll adjustment",
    description:
      "Approve allowances, deductions, and advance repayments before they enter a payroll run.",
    group: "People",
    approval: true,
    fields: [
      date,
      field("staffId", "Staff member", "select", { source: "staff" }),
      field("type", "Adjustment type", "select", {
        options: ["Allowance", "Deduction", "Advance repayment"],
      }),
      field("amount", "Amount (₦)", "number", { min: 0.01 }),
      field("advanceId", "Staff advance", "select", {
        source: "advances",
        required: false,
      }),
      description,
    ],
    columns: [
      { key: "staffId", label: "Staff member", format: "staff" },
      { key: "type", label: "Type" },
      { key: "amount", label: "Amount", format: "money" },
      { key: "date", label: "Effective date", format: "date" },
    ],
  },
  "resource-transfers": {
    title: "Resource transfers",
    singular: "resource transfer",
    description:
      "Move people and equipment between sites while retaining the full assignment history.",
    group: "Resources",
    approval: true,
    fields: [
      date,
      field("type", "Resource type", "select", {
        options: ["Staff", "Equipment"],
      }),
      field("staffId", "Staff member", "select", {
        source: "staff",
        required: false,
      }),
      field("equipmentId", "Equipment", "select", {
        source: "equipment",
        required: false,
      }),
      field("destinationId", "Destination site", "select", { source: "sites" }),
      description,
    ],
    columns: [
      { key: "type", label: "Resource" },
      { key: "resourceName", label: "Name" },
      { key: "siteId", label: "From", format: "site" },
      { key: "destinationName", label: "To" },
      { key: "date", label: "Transfer date", format: "date" },
    ],
  },
  tasks: {
    title: "Tasks & follow-ups",
    singular: "task",
    description:
      "Give site actions a clear owner, due date, and completion record.",
    group: "Project",
    fields: [
      field("name", "Task title"),
      field("assignedTo", "Assigned to", "select", { source: "users" }),
      field("dueDate", "Due date", "date"),
      field("priority", "Priority", "select", {
        options: ["Normal", "High", "Urgent"],
      }),
      field("state", "Task status", "select", {
        options: ["Open", "In progress", "Completed"],
      }),
      description,
    ],
    columns: [
      { key: "name", label: "Action" },
      { key: "assigneeName", label: "Owner" },
      { key: "dueDate", label: "Due", format: "date" },
      { key: "priority", label: "Priority" },
      { key: "state", label: "Status" },
    ],
  },
  requests: {
    title: "Purchase requests",
    singular: "purchase request",
    description:
      "Request materials and services, review the need, and turn approval into a purchase order.",
    group: "Finance",
    approval: true,
    fields: [
      date,
      field("name", "Request title"),
      field("category", "Cost category", "select", { options: categories }),
      field("itemId", "Material", "select", {
        source: "inventory",
        required: false,
      }),
      field("quantity", "Quantity", "number", { min: 0.001 }),
      field("amount", "Estimated cost (₦)", "number", { min: 0.01 }),
      field("dueDate", "Required by", "date"),
      description,
    ],
    columns: [
      { key: "name", label: "Request" },
      { key: "category", label: "Category" },
      { key: "quantity", label: "Quantity", format: "number" },
      { key: "amount", label: "Estimate", format: "money" },
      { key: "dueDate", label: "Required by", format: "date" },
    ],
  },
};
for (const key of moduleKeys) {
  if (SCREEN_TITLES[key]) modules[key].title = SCREEN_TITLES[key]!;
  const columns = SIMPLE_COLUMNS[key];
  if (columns) {
    const selected = modules[key].columns.filter((column) =>
      columns.includes(column.key),
    );
    if (selected.length) modules[key].columns = selected;
  }
  for (const f of modules[key].fields) {
    if (OPTIONAL_FIELDS[key]?.includes(f.key)) f.required = false;
  }
  if (modules[key].approval)
    modules[key].fields.push(
      field("replacesId", "Correction of reversed record", "select", {
        source: key,
        required: false,
      }),
    );
}
const access: Record<Role, Partial<Record<ModuleKey, string>>> = {
  Admin: Object.fromEntries(moduleKeys.map((m) => [m, "all"])),
  "Project manager": Object.fromEntries(
    moduleKeys.map((m) => [
      m,
      m === "payroll"
        ? "view,export"
        : "view,create,edit,submit,approve,export,delete",
    ]),
  ),
  "Site engineer": {
    sites: "view",
    boq: "view",
    "daily-reports": "view,create,edit,submit,export",
    expenses: "view,create,edit,submit",
    advances: "view,create,edit,submit",
    inventory: "view",
    stock: "view,create,edit,submit",
    staff: "view",
    attendance: "view,create,edit,submit",
    stores: "view",
    "stock-counts": "view,create,edit,submit",
    norms: "view",
    targets: "view",
    tasks: "view,edit",
    requests: "view,create,edit,submit",
    equipment: "view",
    documents: "view,create,edit,submit,export",
  },
  "Quantity surveyor": {
    sites: "view",
    boq: "all",
    "daily-reports": "view,approve,export",
    expenses: "view,export",
    budgets: "view,create,edit,submit,export",
    vendors: "view",
    inventory: "view",
    stock: "view,export",
    norms: "all",
    targets: "all",
    stores: "view",
    tasks: "view,create,edit,export",
    documents: "view,create,edit,submit,approve,export",
  },
  Storekeeper: {
    sites: "view",
    boq: "view",
    inventory: "view,create,edit,export,delete",
    stock: "view,create,edit,submit,export",
    stores: "view,create,edit,export",
    "stock-counts": "view,create,edit,submit,export",
    norms: "view,export",
    requests: "view,create,edit,submit,export",
    procurement: "view,create,edit,submit",
    vendors: "view,create,edit,export",
    documents: "view",
  },
  "Finance officer": {
    sites: "view",
    boq: "view,export",
    expenses: "all",
    budgets: "all",
    vendors: "all",
    advances: "all",
    procurement: "all",
    inventory: "view,export",
    stock: "view,export",
    payroll: "view,export,pay",
    "payroll-adjustments": "all",
    requests: "all",
    documents: "view,create,edit,submit,export",
  },
  "HR officer": {
    sites: "view",
    staff: "all",
    attendance: "all",
    payroll: "view,create,edit,submit,export",
    "payroll-adjustments": "view,create,edit,submit,export",
    "resource-transfers": "view,create,edit,submit,export",
    tasks: "view,edit",
    documents: "view,create,edit,submit,export",
  },
  Director: Object.fromEntries(
    moduleKeys.map((m) => [m, "view,approve,export"]),
  ),
  Viewer: {
    sites: "view",
    boq: "view",
    "daily-reports": "view,export",
    documents: "view,export",
  },
};
export function can(user: User, module: ModuleKey, action: Action) {
  if (
    ["payroll", "payroll-adjustments"].includes(module) &&
    !salaryAccess(user)
  )
    return false;
  const custom = user.permissions[module];
  if (custom) return custom.includes(action);
  const value = access[user.role]?.[module];
  return value === "all" || !!value?.split(",").includes(action);
}
export function salaryAccess(user: User) {
  return (
    ["Admin", "HR officer", "Finance officer", "Director"].includes(
      user.role,
    ) || !!user.permissions.payroll?.includes("view")
  );
}
export function scopeAllows(user: User, siteId: string | null) {
  return user.sites.length === 0 || (!!siteId && user.sites.includes(siteId));
}
export const money = (value: unknown, compact = false) =>
  new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: compact ? 1 : 2,
    minimumFractionDigits: 0,
    notation: compact ? "compact" : "standard",
  }).format(Number(value) || 0);
export const number = (value: unknown) =>
  new Intl.NumberFormat("en-NG", { maximumFractionDigits: 2 }).format(
    Number(value) || 0,
  );
export const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
export const approved = (r: ERPRecord) =>
  ["Approved", "Paid"].includes(r.status);
