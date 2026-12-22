import { z } from "zod";
import { moduleKeys, roles, type ModuleKey } from "./config";

const stepSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1).max(80),
    mode: z.enum(["any", "all"]),
    roles: z.array(z.enum(roles)).max(9),
    users: z.array(z.string()).max(100),
  })
  .refine(
    (s) => s.roles.length + s.users.length > 0,
    "Choose a reviewer role or member",
  );
export const approvalPolicySchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(2).max(100),
    module: z.enum(moduleKeys),
    category: z.string().max(100).default(""),
    siteId: z.string().default(""),
    minAmount: z.number().min(0),
    maxAmount: z.number().min(0).nullable(),
    active: z.boolean(),
    steps: z.array(stepSchema).min(1).max(8),
  })
  .refine(
    (p) => p.maxAmount === null || p.maxAmount >= p.minAmount,
    "Maximum amount must follow minimum amount",
  )
  .refine(
    (p) => new Set(p.steps.map((s) => s.id)).size === p.steps.length,
    "Approval step IDs must be unique",
  );
export type ApprovalPolicy = z.infer<typeof approvalPolicySchema>;
export const operationsSchema = z.object({
  customCategories: z
    .array(z.string().trim().min(2).max(100))
    .max(30)
    .default([]),
  approvalPolicies: z.array(approvalPolicySchema).max(50),
  valuation: z.enum(["Standard", "Weighted average", "FIFO"]),
  payroll: z.object({
    standardHours: z.number().positive().max(24),
    paidLeaveFactor: z.number().min(0).max(1),
    restDayFactor: z.number().min(0).max(1),
    strictAttendance: z.boolean(),
    workWeek: z.array(z.number().int().min(0).max(6)).min(1).max(7),
    graceMinutes: z.number().int().min(0).max(180),
    shiftStart: z.string().regex(/^\d{2}:\d{2}$/),
  }),
  notifications: z.object({
    approvals: z.boolean(),
    lowStock: z.boolean(),
    overdueReports: z.boolean(),
    projectDates: z.boolean(),
    equipmentService: z.boolean(),
    payrollClose: z.boolean(),
  }),
  projectStatus: z.enum(["Active", "On hold", "Completed", "Archived"]),
  closeout: z
    .array(
      z.object({
        id: z.string(),
        name: z.string().min(1).max(150),
        done: z.boolean(),
      }),
    )
    .max(30),
  retentionDays: z.number().int().min(365).max(36500),
});
export type OperationsConfig = z.infer<typeof operationsSchema>;
export const defaultOperations: OperationsConfig = {
  customCategories: [],
  approvalPolicies: [],
  valuation: "Standard",
  payroll: {
    standardHours: 8,
    paidLeaveFactor: 0,
    restDayFactor: 0,
    strictAttendance: false,
    workWeek: [1, 2, 3, 4, 5, 6],
    graceMinutes: 15,
    shiftStart: "08:00",
  },
  notifications: {
    approvals: true,
    lowStock: true,
    overdueReports: true,
    projectDates: true,
    equipmentService: true,
    payrollClose: true,
  },
  projectStatus: "Active",
  closeout: [
    {
      id: "quantities",
      name: "Final quantities and BOQ variations verified",
      done: false,
    },
    {
      id: "finance",
      name: "Expenses, advances and payroll reconciled",
      done: false,
    },
    {
      id: "stock",
      name: "Final stock count and equipment handover complete",
      done: false,
    },
    {
      id: "documents",
      name: "As-built drawings and closeout documents approved",
      done: false,
    },
    {
      id: "client",
      name: "Client handover and completion confirmed",
      done: false,
    },
  ],
  retentionDays: 2555,
};
export function moduleNeedsReview(module: ModuleKey) {
  return !["sites", "inventory", "vendors", "equipment", "tasks"].includes(
    module,
  );
}
