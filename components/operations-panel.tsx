"use client";
import { useEffect, useState } from "react";
import {
  Plus,
  Trash2,
  Save,
  ArrowDown,
  ArrowUp,
  ShieldCheck,
  Package,
  CalendarCheck,
  Bell,
  ClipboardCheck,
  LoaderCircle,
} from "lucide-react";
import { modules, moduleKeys, roles, type Snapshot } from "@/lib/config";
import {
  type OperationsConfig,
  type ApprovalPolicy,
} from "@/lib/operations-config";
import { Modal, api, Badge, Empty } from "./ui";
const tabLabels: Record<string, string> = {
  "Approval routes": "Approvals",
  Inventory: "Stock settings",
  "Cost categories": "Categories",
  "Payroll rules": "Pay settings",
  Notifications: "Reminders",
  "Project closeout": "Project status",
};
const tabs = [
  { name: "Approval routes", icon: ShieldCheck },
  { name: "Inventory", icon: Package },
  { name: "Cost categories", icon: ClipboardCheck },
  { name: "Payroll rules", icon: CalendarCheck },
  { name: "Notifications", icon: Bell },
  { name: "Project closeout", icon: ClipboardCheck },
];
export function OperationsPanel({
  snapshot,
  onChanged,
  toast,
}: {
  snapshot: Snapshot;
  onChanged: () => Promise<void>;
  toast: (s: string) => void;
}) {
  const [config, setConfig] = useState<OperationsConfig | null>(null),
    [version, setVersion] = useState(0),
    [tab, setTab] = useState("Approval routes"),
    [policy, setPolicy] = useState<ApprovalPolicy | null>(null),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [emailConfigured, setEmailConfigured] = useState(false);
  useEffect(() => {
    let active = true;
    api("/api/operations")
      .then((result) => {
        if (active) {
          setConfig(result.config);
          setVersion(result.version);
          setEmailConfigured(result.emailConfigured);
        }
      })
      .catch((e) => setError(e.message));
    return () => {
      active = false;
    };
  }, []);
  if (snapshot.user.role !== "Admin")
    return (
      <Empty
        title="Administrator access required"
        description="Operations policies are managed by your company administrator."
      />
    );
  if (!config)
    return (
      <div className="panel empty-state">
        <LoaderCircle className="spin" />
        {error || "Loading project policies…"}
      </div>
    );
  const current = config;
  const update = <K extends keyof OperationsConfig>(
    key: K,
    value: OperationsConfig[K],
  ) => setConfig({ ...current, [key]: value });
  function addPolicy() {
    setPolicy({
      id: crypto.randomUUID(),
      name: "",
      module: "expenses",
      category: "",
      siteId: "",
      minAmount: 0,
      maxAmount: null,
      active: true,
      steps: [
        {
          id: crypto.randomUUID(),
          name: "Director review",
          mode: "any",
          roles: ["Director"],
          users: [],
        },
      ],
    });
  }
  async function save() {
    setBusy(true);
    setError("");
    try {
      await api("/api/operations", {
        config: {
          ...current,
          customCategories: [
            ...new Set(
              current.customCategories.map((v) => v.trim()).filter(Boolean),
            ),
          ],
        },
        version,
        reason,
      });
      const next = await api("/api/operations");
      setConfig(next.config);
      setVersion(next.version);
      setReason("");
      await onChanged();
      toast("Operations policies saved and audited.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="operations-tabs">
        {tabs.map(({ name, icon: Icon }) => (
          <button
            key={name}
            className={tab === name ? "selected" : ""}
            onClick={() => setTab(name)}
          >
            <Icon size={15} />
            {tabLabels[name] || name}
          </button>
        ))}
      </div>
      <section className="panel operations-panel">
        {tab === "Cost categories" && (
          <div className="settings-panel">
            <h2>Additional cost categories</h2>
            <p className="settings-copy">
              Add company categories for expenses, budgets, purchase requests
              and purchase orders. Existing standard categories remain
              available.
            </p>
            <label>
              One category per line
              <textarea
                rows={8}
                value={current.customCategories.join("\n")}
                onChange={(e) =>
                  update("customCategories", e.target.value.split("\n"))
                }
              />
              <small>
                Use distinct names, each between 2 and 100 characters. Save
                policies to apply.
              </small>
            </label>
          </div>
        )}
        {tab === "Approval routes" && (
          <>
            <div className="panel-heading">
              <div>
                <h2>Approval routes</h2>
                <p>
                  Rules match module, site, category and amount. Each step
                  follows the previous one.
                </p>
              </div>
              <button className="button primary" onClick={addPolicy}>
                <Plus size={15} />
                Add route
              </button>
            </div>
            {current.approvalPolicies.length ? (
              <div className="policy-list">
                {current.approvalPolicies.map((p) => (
                  <article className="policy-card" key={p.id}>
                    <div className="policy-card-heading">
                      <div>
                        <h3>{p.name}</h3>
                        <p>
                          {modules[p.module].title} ·{" "}
                          {p.siteId
                            ? String(
                                snapshot.records.find((s) => s.id === p.siteId)
                                  ?.data.name,
                              )
                            : "All sites"}{" "}
                          · {p.category || "All categories"}
                        </p>
                      </div>
                      <Badge status={p.active ? "Active" : "Inactive"} />
                      <button
                        className="button secondary"
                        onClick={() => setPolicy(structuredClone(p))}
                      >
                        Edit
                      </button>
                      <button
                        className="icon-button"
                        aria-label={`Remove ${p.name}`}
                        onClick={() =>
                          update(
                            "approvalPolicies",
                            current.approvalPolicies.filter(
                              (x) => x.id !== p.id,
                            ),
                          )
                        }
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                    <div className="approval-step-flow">
                      {p.steps.map((step, i) => (
                        <div key={step.id}>
                          <span>{i + 1}</span>
                          <strong>{step.name}</strong>
                          <small>
                            {step.mode === "all"
                              ? "All assigned reviewers"
                              : "Any assigned reviewer"}
                          </small>
                          <p>
                            {step.roles.join(", ")}
                            {step.users.length
                              ? ` · ${step.users.length} named member(s)`
                              : ""}
                          </p>
                        </div>
                      ))}
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <Empty
                title="Standard approval rules are active"
                description="Records use the approval limits in Workspace settings. Add a route for category, site, or sequential and parallel reviews."
              />
            )}
            <p className="info-note">
              Routes are copied to each submission so later policy edits do not
              rewrite an in-flight review. Creator/approver separation, MFA and
              individual approval limits still apply.
            </p>
          </>
        )}
        {tab === "Inventory" && (
          <div className="settings-panel">
            <h2>Stock valuation</h2>
            <p className="settings-copy">
              Quantity balances always derive from approved movements. Choose
              how current on-hand stock and future issue values are calculated.
            </p>
            <label>
              Valuation method
              <select
                value={current.valuation}
                onChange={(e) =>
                  update(
                    "valuation",
                    e.target.value as OperationsConfig["valuation"],
                  )
                }
              >
                {["Standard", "Weighted average", "FIFO"].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <div className="policy-explainer">
              <strong>{current.valuation}</strong>
              <p>
                {current.valuation === "Standard"
                  ? "On-hand quantity × material catalog standard cost."
                  : current.valuation === "FIFO"
                    ? "Issues consume the oldest remaining receipt cost layers first."
                    : "Receipts update the average on-hand cost; issues use that average."}
              </p>
            </div>
            <p className="info-note">
              Unit conversions belong to each material. Count adjustments
              require approval and cannot overwrite movements posted since the
              count. Receipt costs, batches and expiry dates are captured in
              Stock movements.
            </p>
          </div>
        )}
        {tab === "Payroll rules" && (
          <div className="settings-panel">
            <h2>Attendance & payroll policy</h2>
            <p className="settings-copy">
              Rules are captured on calculated payroll so approved runs remain
              reproducible.
            </p>
            <div className="form-grid">
              <label>
                Standard hours per day
                <input
                  type="number"
                  min={1}
                  max={24}
                  value={current.payroll.standardHours}
                  onChange={(e) =>
                    update("payroll", {
                      ...current.payroll,
                      standardHours: Number(e.target.value),
                    })
                  }
                />
              </label>
              <label>
                Paid leave factor
                <input
                  type="number"
                  min={0}
                  max={1}
                  step={0.5}
                  value={current.payroll.paidLeaveFactor}
                  onChange={(e) =>
                    update("payroll", {
                      ...current.payroll,
                      paidLeaveFactor: Number(e.target.value),
                    })
                  }
                />
                <small>0 = unpaid, 0.5 = half pay, 1 = full pay.</small>
              </label>
              <label>
                Rest day pay factor
                <input
                  type="number"
                  min={0}
                  max={1}
                  step={0.5}
                  value={current.payroll.restDayFactor}
                  onChange={(e) =>
                    update("payroll", {
                      ...current.payroll,
                      restDayFactor: Number(e.target.value),
                    })
                  }
                />
              </label>
              <label>
                Shift start
                <input
                  type="time"
                  value={current.payroll.shiftStart}
                  onChange={(e) =>
                    update("payroll", {
                      ...current.payroll,
                      shiftStart: e.target.value,
                    })
                  }
                />
              </label>
              <label>
                Grace period (minutes)
                <input
                  type="number"
                  min={0}
                  max={180}
                  value={current.payroll.graceMinutes}
                  onChange={(e) =>
                    update("payroll", {
                      ...current.payroll,
                      graceMinutes: Number(e.target.value),
                    })
                  }
                />
              </label>
            </div>
            <h3 className="section-label">Scheduled working days</h3>
            <div className="weekday-selector">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(
                (day, i) => (
                  <label className="check-label" key={day}>
                    <input
                      type="checkbox"
                      checked={current.payroll.workWeek.includes(i)}
                      onChange={(e) =>
                        update("payroll", {
                          ...current.payroll,
                          workWeek: e.target.checked
                            ? [...current.payroll.workWeek, i]
                            : current.payroll.workWeek.filter((d) => d !== i),
                        })
                      }
                    />
                    {day}
                  </label>
                ),
              )}
            </div>
            <label className="check-label">
              <input
                type="checkbox"
                checked={current.payroll.strictAttendance}
                onChange={(e) =>
                  update("payroll", {
                    ...current.payroll,
                    strictAttendance: e.target.checked,
                  })
                }
              />
              <span>
                Require approved attendance for every scheduled day
                <small>
                  When disabled, missing attendance is listed as a payroll
                  warning. Approved attendance still supplies the actual pay
                  calculation.
                </small>
              </span>
            </label>
            <p className="info-note">
              Monthly pay uses the payroll run&apos;s scheduled-day divisor.
              Crew pay is one agreed amount per run with attendance. Use
              approved Payroll adjustments for allowances, deductions and
              advance repayments.
            </p>
          </div>
        )}
        {tab === "Notifications" && (
          <div className="settings-panel">
            <h2>Project reminders</h2>
            <p className="settings-copy">
              Scheduled checks run daily at 08:00 Africa/Lagos. Alerts appear in
              the app; each member can opt into an email digest.
            </p>
            {Object.entries({
              approvals: "Approval requests and returned records",
              lowStock: "Low inventory and expiring materials",
              overdueReports:
                "Missing daily reports and overdue purchase deliveries",
              projectDates: "Approaching project finish",
              equipmentService: "Equipment service dates",
              payrollClose: "Payroll preparation and unpaid approved payroll",
            }).map(([key, label]) => (
              <label key={key} className="check-label">
                <input
                  type="checkbox"
                  checked={
                    current.notifications[
                      key as keyof OperationsConfig["notifications"]
                    ]
                  }
                  onChange={(e) =>
                    update("notifications", {
                      ...current.notifications,
                      [key]: e.target.checked,
                    })
                  }
                />
                {label}
              </label>
            ))}
            <p className="info-note">
              Email provider:{" "}
              {emailConfigured
                ? "Configured"
                : "Needs a Resend API key and verified sender in Vercel"}
              . In-app reminders work independently of email delivery.
            </p>
          </div>
        )}
        {tab === "Project closeout" && (
          <div className="settings-panel">
            <h2>Project lifecycle & retention</h2>
            <p className="settings-copy">
              Closing a project preserves its records and exports while
              preventing operational edits.
            </p>
            <div className="form-grid">
              <label>
                Project status
                <select
                  value={current.projectStatus}
                  onChange={(e) =>
                    update(
                      "projectStatus",
                      e.target.value as OperationsConfig["projectStatus"],
                    )
                  }
                >
                  {["Active", "On hold", "Completed", "Archived"].map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label>
                Record retention policy (days)
                <input
                  type="number"
                  min={365}
                  max={36500}
                  value={current.retentionDays}
                  onChange={(e) =>
                    update("retentionDays", Number(e.target.value))
                  }
                />
                <small>
                  Approved records are retained; this policy does not silently
                  delete them.
                </small>
              </label>
            </div>
            <h3 className="section-label">Closeout checklist</h3>
            {current.closeout.map((c) => (
              <label className="check-label" key={c.id}>
                <input
                  type="checkbox"
                  checked={c.done}
                  onChange={(e) =>
                    update(
                      "closeout",
                      current.closeout.map((item) =>
                        item.id === c.id
                          ? { ...item, done: e.target.checked }
                          : item,
                      ),
                    )
                  }
                />
                {c.name}
              </label>
            ))}
            <p className="info-note">
              Complete the checklist, resolve submitted records, settle approved
              expenses/payroll and retire advances before closing. Reopening
              requires a logged reason.
            </p>
          </div>
        )}
        <div className="operations-save">
          <label>
            Reason for policy changes
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain what changed and why"
              minLength={8}
            />
          </label>
          <button
            className="button primary"
            disabled={busy || reason.trim().length < 8}
            onClick={save}
          >
            {busy ? (
              <LoaderCircle className="spin" size={15} />
            ) : (
              <Save size={15} />
            )}
            Save policies
          </button>
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </section>
      {policy && (
        <Modal
          wide
          title="Approval route"
          description="Select the people or roles that review each step. All reviewers in an 'all' step must approve before the next step starts."
          onClose={() => setPolicy(null)}
        >
          <div className="modal-body">
            <div className="form-grid">
              <label>
                Route name
                <input
                  value={policy.name}
                  onChange={(e) =>
                    setPolicy({ ...policy, name: e.target.value })
                  }
                />
              </label>
              <label>
                Module
                <select
                  value={policy.module}
                  onChange={(e) =>
                    setPolicy({
                      ...policy,
                      module: e.target.value as ApprovalPolicy["module"],
                    })
                  }
                >
                  {moduleKeys
                    .filter((k) => modules[k].approval)
                    .map((k) => (
                      <option value={k} key={k}>
                        {modules[k].title}
                      </option>
                    ))}
                </select>
              </label>
            </div>
            <details className="simple-details">
              <summary>
                When this route applies <span>Optional limits and filters</span>
              </summary>
              <div className="form-grid">
                <label>
                  Site
                  <select
                    value={policy.siteId}
                    onChange={(e) =>
                      setPolicy({ ...policy, siteId: e.target.value })
                    }
                  >
                    <option value="">All sites</option>
                    {snapshot.records
                      .filter((r) => r.module === "sites")
                      .map((s) => (
                        <option value={s.id} key={s.id}>
                          {String(s.data.name)}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Category
                  <input
                    value={policy.category}
                    onChange={(e) =>
                      setPolicy({ ...policy, category: e.target.value })
                    }
                    placeholder="All categories"
                  />
                </label>
                <label>
                  Minimum amount (₦)
                  <input
                    type="number"
                    min={0}
                    value={policy.minAmount}
                    onChange={(e) =>
                      setPolicy({
                        ...policy,
                        minAmount: Number(e.target.value),
                      })
                    }
                  />
                </label>
                <label>
                  Maximum amount (₦)
                  <input
                    type="number"
                    min={0}
                    value={policy.maxAmount ?? ""}
                    onChange={(e) =>
                      setPolicy({
                        ...policy,
                        maxAmount: e.target.value
                          ? Number(e.target.value)
                          : null,
                      })
                    }
                    placeholder="No upper limit"
                  />
                </label>
              </div>
            </details>
            <label className="check-label">
              <input
                type="checkbox"
                checked={policy.active}
                onChange={(e) =>
                  setPolicy({ ...policy, active: e.target.checked })
                }
              />
              Route active
            </label>
            {policy.steps.map((step, i) => (
              <section key={step.id} className="route-step-editor">
                <div className="section-label">
                  <span>Step {i + 1}</span>
                  <div className="inline-actions">
                    <button
                      className="icon-button"
                      aria-label="Move step up"
                      disabled={i === 0}
                      onClick={() => {
                        const steps = [...policy.steps];
                        [steps[i - 1], steps[i]] = [steps[i], steps[i - 1]];
                        setPolicy({ ...policy, steps });
                      }}
                    >
                      <ArrowUp size={14} />
                    </button>
                    <button
                      className="icon-button"
                      aria-label="Move step down"
                      disabled={i === policy.steps.length - 1}
                      onClick={() => {
                        const steps = [...policy.steps];
                        [steps[i + 1], steps[i]] = [steps[i], steps[i + 1]];
                        setPolicy({ ...policy, steps });
                      }}
                    >
                      <ArrowDown size={14} />
                    </button>
                    <button
                      className="icon-button"
                      aria-label="Remove step"
                      disabled={policy.steps.length === 1}
                      onClick={() =>
                        setPolicy({
                          ...policy,
                          steps: policy.steps.filter((s) => s.id !== step.id),
                        })
                      }
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
                <div className="form-grid">
                  <label>
                    Step name
                    <input
                      value={step.name}
                      onChange={(e) =>
                        setPolicy({
                          ...policy,
                          steps: policy.steps.map((s) =>
                            s.id === step.id
                              ? { ...s, name: e.target.value }
                              : s,
                          ),
                        })
                      }
                    />
                  </label>
                  <label>
                    Review rule
                    <select
                      value={step.mode}
                      onChange={(e) =>
                        setPolicy({
                          ...policy,
                          steps: policy.steps.map((s) =>
                            s.id === step.id
                              ? { ...s, mode: e.target.value as "any" | "all" }
                              : s,
                          ),
                        })
                      }
                    >
                      <option value="any">Any one assigned reviewer</option>
                      <option value="all">All assigned reviewers</option>
                    </select>
                  </label>
                </div>
                <h4>Reviewer roles</h4>
                <div className="role-checkbox-grid">
                  {roles.map((role) => (
                    <label className="check-label" key={role}>
                      <input
                        type="checkbox"
                        checked={step.roles.includes(role)}
                        onChange={(e) =>
                          setPolicy({
                            ...policy,
                            steps: policy.steps.map((s) =>
                              s.id === step.id
                                ? {
                                    ...s,
                                    roles: e.target.checked
                                      ? [...s.roles, role]
                                      : s.roles.filter((r) => r !== role),
                                  }
                                : s,
                            ),
                          })
                        }
                      />
                      {role}
                    </label>
                  ))}
                </div>
                <label>
                  Specific reviewers
                  <select
                    multiple
                    value={step.users}
                    onChange={(e) =>
                      setPolicy({
                        ...policy,
                        steps: policy.steps.map((s) =>
                          s.id === step.id
                            ? {
                                ...s,
                                users: Array.from(e.target.selectedOptions).map(
                                  (o) => o.value,
                                ),
                              }
                            : s,
                        ),
                      })
                    }
                  >
                    {snapshot.users
                      .filter((u) => u.active)
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} · {u.role}
                        </option>
                      ))}
                  </select>
                  <small>
                    Optional. Role and named reviewers form one eligible group.
                  </small>
                </label>
              </section>
            ))}
            <button
              className="button secondary"
              onClick={() =>
                setPolicy({
                  ...policy,
                  steps: [
                    ...policy.steps,
                    {
                      id: crypto.randomUUID(),
                      name: `Review ${policy.steps.length + 1}`,
                      mode: "any",
                      roles: [],
                      users: [],
                    },
                  ],
                })
              }
            >
              <Plus size={14} />
              Add review step
            </button>
          </div>
          <div className="modal-footer">
            <button
              className="button secondary"
              onClick={() => setPolicy(null)}
            >
              Cancel
            </button>
            <button
              className="button primary"
              disabled={
                !policy.name ||
                policy.steps.some(
                  (s) => !s.name || s.roles.length + s.users.length === 0,
                )
              }
              onClick={() => {
                update("approvalPolicies", [
                  ...current.approvalPolicies.filter((p) => p.id !== policy.id),
                  policy,
                ]);
                setPolicy(null);
              }}
            >
              Apply route to policy draft
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
