import {
  today,
  type Data,
  type ERPRecord,
  type ModuleKey,
  type Workspace,
} from "./config";

/** Defaults describe the workflow, never an unobserved weather, recipient or delivery date. */
export function simpleInput(
  module: ModuleKey,
  input: Data,
  workspace?: Workspace | null,
  previous?: ERPRecord,
): Data {
  const d: Data = { ...input };
  const fill = (key: string, value: unknown) => {
    if (d[key] === undefined || d[key] === null || d[key] === "")
      d[key] = value;
  };
  if (!previous) {
    fill("date", today());
    if (
      ["boq", "inventory", "equipment", "budgets", "vendors"].includes(module)
    )
      fill(
        "code",
        `${module.toUpperCase().replaceAll("-", "").slice(0, 3)}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      );
    if (module === "staff")
      fill(
        "staffNumber",
        `STF-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      );
    if (module === "sites") {
      fill("startDate", today());
      fill("state", "Active");
    }
    if (module === "boq") {
      fill("package", "General work");
      fill("startDate", workspace?.startDate || today());
      fill("endDate", workspace?.endDate || d.startDate);
      fill("reason", "Initial work item");
    }
    if (module === "budgets") fill("reason", "Initial budget allocation");
    if (module === "inventory") {
      fill("reorderLevel", 0);
      fill("cost", 0);
    }
    if (module === "staff") {
      fill("payBasis", "Daily");
      fill("startDate", today());
      fill("rateEffective", d.startDate);
      fill("state", "Active");
    }
    if (module === "equipment") {
      fill("ownership", "Owned");
      fill("state", "Available");
      if (d.ownership === "Owned") fill("dailyRate", 0);
    }
    if (module === "vendors" || module === "stores") fill("state", "Active");
    if (module === "daily-reports") fill("shift", "Day");
    if (module === "attendance") {
      fill("state", "Present");
      fill("hours", d.state === "Present" ? 8 : 0);
      fill("overtime", 0);
    }
    if (module === "payroll") {
      fill("name", `${d.startDate || ""} – ${d.endDate || ""}`);
      fill("workingDays", 26);
      fill("overtimeMultiplier", 1.5);
    }
    if (module === "documents") {
      if (!d.supersedesId) fill("revision", "Rev 01");
      fill("shared", "Internal");
    }
    if (module === "norms") fill("tolerance", 0);
    if (module === "tasks") {
      fill("state", "Open");
      fill("priority", "Normal");
    }
  }
  return d;
}

/** Browser defaults omit generated identifiers; the server issues those during the save. */
export function formDefaults(
  module: ModuleKey,
  workspace: Workspace,
  existing?: ERPRecord,
  draft?: Data,
): Data {
  const d = simpleInput(
    module,
    {
      date: today(),
      startDate: module === "boq" ? workspace.startDate : today(),
      endDate:
        module === "boq"
          ? workspace.endDate
          : module === "staff"
            ? ""
            : today(),
      ...existing?.data,
      ...draft,
    },
    workspace,
    existing,
  );
  if (!existing && !draft?.code) delete d.code;
  if (!existing && !draft?.staffNumber) delete d.staffNumber;
  if (existing && ["Approved", "Paid"].includes(existing.status)) {
    if (["boq", "budgets"].includes(module)) d.reason = "";
    if (module === "staff") d.changeReason = "";
  }
  return d;
}
