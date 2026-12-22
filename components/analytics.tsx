"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import {
  TrendingUp,
  Wallet,
  Package,
  UsersRound,
  LoaderCircle,
  ArrowUpRight,
  Download,
  TriangleAlert,
} from "lucide-react";
import { money, number, type Snapshot, type ERPRecord } from "@/lib/config";
import type { Insights } from "@/lib/insights";
import { displayDate } from "@/lib/metrics";
import { api, Metric, Empty } from "./ui";
export function Analytics({
  snapshot,
  site,
  start,
  end,
  onOpen,
}: {
  snapshot: Snapshot;
  site: string;
  start: string;
  end: string;
  onOpen: (r: ERPRecord) => void;
}) {
  const [tab, setTab] = useState("Delivery"),
    [workItem, setWorkItem] = useState(""),
    [data, setData] = useState<Insights | null>(null),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({
      site,
      from: start,
      to: end,
      workItem,
    });
    api(`/api/insights?${params}`)
      .then((d) => {
        if (active) {
          setData(d);
          setError("");
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [site, start, end, workItem, snapshot.records]);
  const open = (id: string) => {
    const record = snapshot.records.find((r) => r.id === id);
    if (record) onOpen(record);
  };
  if (!data)
    return (
      <section className="panel empty-state">
        <LoaderCircle className="spin" />
        {error || "Reconciling project records…"}
      </section>
    );
  const tabs = [
    "Delivery",
    ...(data.permissions.finance ? ["Cost control"] : []),
    ...(data.permissions.inventory ? ["Materials"] : []),
    "Workforce",
  ];
  const selected = data.progress.workItems.find(
    (w) => w.id === (workItem || data.progress.selectedWorkItem),
  );
  const values = data.progress.production.map((p) => p.production),
    max = Math.max(1, ...values);
  return (
    <>
      <div className="operations-tabs">
        {tabs.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={tab === t ? "selected" : ""}
          >
            {t}
          </button>
        ))}
        <span className="analytics-scope">
          {displayDate(start)} – {displayDate(end)} · Approved data
        </span>
      </div>
      {error && <p className="form-error">{error}</p>}
      {tab === "Delivery" && (
        <>
          <div className="metrics-grid">
            <Metric
              label="Physical completion"
              value={`${number(data.progress.completion)}%`}
              note="BOQ value-weighted · approved reports"
              icon={<TrendingUp size={17} />}
            />
            <Metric
              label="Planned completion"
              value={`${number(data.progress.planned)}%`}
              note="Dated targets or per-item linear baseline"
              icon={<TrendingUp size={17} />}
            />
            <Metric
              label="Work items"
              value={String(data.progress.workItems.length)}
              note="Approved BOQ baseline items"
              icon={<Package size={17} />}
            />
            <Metric
              label="Output in period"
              value={
                selected ? `${number(selected.inPeriod)} ${selected.unit}` : "—"
              }
              note={selected?.name || "Choose a work item"}
              icon={<TrendingUp size={17} />}
            />
          </div>
          <section className="panel">
            <div className="panel-heading">
              <div>
                <h2>Daily production</h2>
                <p>
                  {selected?.name || "No approved work items"} ·{" "}
                  {selected?.unit || ""} ·{" "}
                  {data.progress.production.length > 180
                    ? "Grouped production"
                    : "Approved quantities"}
                </p>
              </div>
              <label className="inline-select">
                Work item
                <select
                  value={workItem || data.progress.selectedWorkItem}
                  onChange={(e) => setWorkItem(e.target.value)}
                >
                  {data.progress.workItems.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({w.unit})
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {selected ? (
              <>
                <div
                  className="production-bars"
                  role="img"
                  aria-label={`Approved production of ${selected.name} in ${selected.unit}`}
                >
                  <svg viewBox="0 0 900 220">
                    <line
                      x1="35"
                      x2="875"
                      y1="180"
                      y2="180"
                      stroke="var(--border)"
                    />
                    {data.progress.production.map((p, i) => {
                      const width = 840 / Math.max(1, values.length),
                        height = (p.production / max) * 145;
                      return (
                        <g key={p.date}>
                          <title>
                            {p.date}: {number(p.production)} {selected.unit}
                          </title>
                          <rect
                            x={35 + i * width + 1}
                            y={180 - height}
                            width={Math.max(1, width - 3)}
                            height={Math.max(0, height)}
                            fill="var(--chart-line)"
                            rx="2"
                          />
                          {i % Math.max(1, Math.ceil(values.length / 7)) ===
                            0 && (
                            <text
                              x={35 + i * width}
                              y="205"
                              fill="var(--muted)"
                              fontSize="10"
                            >
                              {p.date.slice(5)}
                            </text>
                          )}
                        </g>
                      );
                    })}
                    <text x="2" y="30" fill="var(--muted)" fontSize="10">
                      {number(max)}
                    </text>
                  </svg>
                </div>
                <div className="forecast-note">
                  <strong>
                    Forecast finish:{" "}
                    {selected.forecast
                      ? displayDate(selected.forecast)
                      : "Insufficient recent production"}
                  </strong>
                  <span>{data.progress.forecastAssumption}</span>
                </div>
                <details className="analytics-data">
                  <summary>View chart data and remaining-work trend</summary>
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Daily / bucket output</th>
                          <th>Cumulative</th>
                          <th>Planned cumulative</th>
                          <th>Remaining</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.progress.production.map((p) => (
                          <tr key={p.date}>
                            <td>{displayDate(p.date)}</td>
                            <td>
                              {number(p.production)} {selected.unit}
                            </td>
                            <td>{number(p.actual)}</td>
                            <td>{number(p.planned)}</td>
                            <td>{number(p.remaining)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              </>
            ) : (
              <Empty title="Add approved BOQ items and reports" />
            )}
          </section>
          <section className="panel progress-register">
            <div className="panel-heading">
              <div>
                <h2>Quantity and unit-cost reconciliation</h2>
                <p>
                  Cost per unit uses approved expenses explicitly linked to a
                  work item.
                </p>
              </div>
              <a
                className="button secondary"
                href={`/api/export?module=progress&format=xlsx&site=${site}&from=${start}&to=${end}`}
              >
                <Download size={14} />
                Export
              </a>
            </div>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Work item</th>
                    <th>Target</th>
                    <th>Opening</th>
                    <th>In period</th>
                    <th>Actual</th>
                    <th>Remaining</th>
                    <th>Complete</th>
                    {data.permissions.finance && <th>Linked cost / unit</th>}
                  </tr>
                </thead>
                <tbody>
                  {data.progress.workItems.map((w) => (
                    <tr
                      key={w.id}
                      onClick={() => open(w.id)}
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") open(w.id);
                      }}
                    >
                      <td className="strong">{w.name}</td>
                      <td>
                        {number(w.target)} {w.unit}
                      </td>
                      <td>{number(w.opening)}</td>
                      <td>{number(w.inPeriod)}</td>
                      <td>{number(w.actual)}</td>
                      <td>{number(w.remaining)}</td>
                      <td>{number(w.percent)}%</td>
                      {data.permissions.finance && (
                        <td>
                          {w.costPerUnit === null ? "—" : money(w.costPerUnit)}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
      {tab === "Cost control" && (
        <>
          <div className="metrics-grid">
            <Metric
              label="Approved actual"
              value={money(data.finance.approved, true)}
              note="Expenses in selected period"
              icon={<Wallet size={17} />}
            />
            <Metric
              label="Paid / retired actual"
              value={money(data.finance.paid, true)}
              note="Paid directly or retired from paid advances"
              icon={<Wallet size={17} />}
            />
            <Metric
              label="Open commitments"
              value={money(data.finance.committed, true)}
              note="Approved PO value less linked approved expenses"
              icon={<Wallet size={17} />}
            />
            <Metric
              label="Unallocated spend"
              value={money(data.finance.unallocated, true)}
              note="Approved expenses without a cost code"
              icon={<Wallet size={17} />}
            />
          </div>
          <section className="panel">
            <div className="panel-heading">
              <div>
                <h2>Budget vs. actual and commitments</h2>
                <p>
                  Cumulative through {displayDate(end)} · NGN · Approved
                  allocations and expenses
                </p>
              </div>
              <Link href="/budgets" className="text-link">
                Manage cost codes <ArrowUpRight size={14} />
              </Link>
            </div>
            {data.finance.budgets.length ? (
              <div className="table-scroll progress-register">
                <table>
                  <thead>
                    <tr>
                      <th>Cost code</th>
                      <th>Budget</th>
                      <th>Approved actual</th>
                      <th>Paid actual</th>
                      <th>Open commitments</th>
                      <th>Available balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.finance.budgets.map((b) => (
                      <tr
                        key={b.id}
                        onClick={() => open(b.id)}
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") open(b.id);
                        }}
                      >
                        <td className="strong">
                          {b.code} · {b.name}
                        </td>
                        <td>{money(b.budget)}</td>
                        <td>{money(b.actual)}</td>
                        <td>{money(b.paid)}</td>
                        <td>{money(b.committed)}</td>
                        <td className={b.remaining < 0 ? "overrun" : ""}>
                          {money(b.remaining)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty
                title="No approved budget allocations"
                description="Add cost codes and link expenses and purchase orders to reconcile each allocation."
              />
            )}
          </section>
          <div className="dashboard-bottom-grid analytics-grid">
            <section className="panel">
              <div className="panel-heading">
                <h2>Spend by category</h2>
              </div>
              <div className="category-chart">
                {data.finance.categories.map((c) => (
                  <Link
                    href={`/expenses?category=${encodeURIComponent(c.name)}`}
                    key={c.name}
                  >
                    <div>
                      <span>{c.name}</span>
                      <strong>{money(c.amount)}</strong>
                    </div>
                    <div className="progress-track">
                      <i
                        style={{
                          width: `${data.finance.approved ? (c.amount / data.finance.approved) * 100 : 0}%`,
                        }}
                      />
                    </div>
                  </Link>
                ))}
              </div>
            </section>
            <section className="panel">
              <div className="panel-heading">
                <h2>Purchase order commitments</h2>
              </div>
              <div className="table-scroll progress-register">
                <table>
                  <thead>
                    <tr>
                      <th>Order</th>
                      <th>Order value</th>
                      <th>Invoiced</th>
                      <th>Outstanding</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.finance.commitments.map((c) => (
                      <tr
                        key={c.id}
                        onClick={() => open(c.id)}
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") open(c.id);
                        }}
                      >
                        <td>{c.reference}</td>
                        <td>{money(c.orderValue)}</td>
                        <td>{money(c.invoiced)}</td>
                        <td>{money(c.outstanding)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </>
      )}
      {tab === "Materials" && (
        <>
          <div className="metrics-grid">
            <Metric
              label="On-hand valuation"
              value={money(
                data.inventory.reduce((n, p) => n + p.value, 0),
                true,
              )}
              note={`${data.scope.valuation} · Through selected cutoff`}
              icon={<Package size={17} />}
            />
            <Metric
              label="Low stock positions"
              value={String(data.inventory.filter((p) => p.low).length)}
              note="At or below the material reorder threshold"
              icon={<TriangleAlert size={17} />}
            />
            <Metric
              label="Expiring batches"
              value={String(
                data.inventory.reduce((n, p) => n + p.expiring.length, 0),
              )}
              note="Remaining receipt layers expiring within 30 days"
              icon={<Package size={17} />}
            />
            <Metric
              label="Usage variances"
              value={String(data.usage.filter((u) => u.flag).length)}
              note="Above approved tolerance · Requires review"
              icon={<TriangleAlert size={17} />}
            />
          </div>
          <section className="panel">
            <div className="panel-heading">
              <div>
                <h2>On-hand, movement and aging</h2>
                <p>
                  Approved stock ledger through {displayDate(end)} · Quantities
                  use each material&apos;s base unit
                </p>
              </div>
              <Link href="/stock" className="text-link">
                Source ledger <ArrowUpRight size={14} />
              </Link>
            </div>
            <div className="table-scroll progress-register">
              <table>
                <thead>
                  <tr>
                    <th>Material / site</th>
                    <th>Closing quantity</th>
                    <th>Receipts</th>
                    <th>Issues</th>
                    <th>Transfers in / out</th>
                    <th>Value</th>
                    <th>Oldest layer</th>
                    <th>Stock status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.inventory.map((p) => (
                    <tr
                      key={`${p.id}:${p.siteId}`}
                      onClick={() => open(p.id)}
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") open(p.id);
                      }}
                    >
                      <td>
                        <strong>{p.name}</strong>
                        <small>{p.siteName}</small>
                      </td>
                      <td>
                        {number(p.quantity)} {p.unit}
                      </td>
                      <td>{number(p.received)}</td>
                      <td>{number(p.issued)}</td>
                      <td>
                        {number(p.transferredIn)} / {number(p.transferredOut)}
                      </td>
                      <td>{money(p.value)}</td>
                      <td>{p.agingDays} days</td>
                      <td className={p.low ? "overrun" : ""}>
                        {p.low ? "Reorder required" : "In stock"}
                        {p.expiring.length ? " · Check expiry" : ""}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section className="panel progress-register">
            <div className="panel-heading">
              <div>
                <h2>Consumption vs. approved norms</h2>
                <p>
                  Issued less returned materials, compared with approved
                  production in the selected period. Variance is a review flag,
                  not a declaration of loss.
                </p>
              </div>
              <Link href="/norms" className="text-link">
                Manage norms <ArrowUpRight size={14} />
              </Link>
            </div>
            {data.usage.length ? (
              <div className="table-scroll progress-register">
                <table>
                  <thead>
                    <tr>
                      <th>Norm</th>
                      <th>Production</th>
                      <th>Baseline / unit</th>
                      <th>Expected use</th>
                      <th>Actual use</th>
                      <th>Variance</th>
                      <th>Variance %</th>
                      <th>Review</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.usage.map((u) => (
                      <tr
                        key={u.id}
                        onClick={() => open(u.id)}
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") open(u.id);
                        }}
                      >
                        <td>{u.name}</td>
                        <td>{number(u.produced)}</td>
                        <td>{number(u.norm)}</td>
                        <td>{number(u.expected)}</td>
                        <td>{number(u.consumed)}</td>
                        <td>{number(u.variance)}</td>
                        <td>
                          {u.variancePercent === null
                            ? "No production"
                            : `${number(u.variancePercent)}%`}
                        </td>
                        <td className={u.flag ? "overrun" : ""}>
                          {u.flag ? "Investigate variance" : "Within tolerance"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty
                title="No approved usage norms"
                description="Create a material/work-item norm to compare consumption with delivery."
              />
            )}
          </section>
        </>
      )}
      {tab === "Workforce" && (
        <>
          <div className="metrics-grid">
            <Metric
              label="Active staff"
              value={String(data.workforce.staff)}
              note="Approved staff profiles at authorized sites"
              icon={<UsersRound size={17} />}
            />
            <Metric
              label="Attendance records"
              value={String(data.workforce.attendance)}
              note="Approved in the selected period"
              icon={<UsersRound size={17} />}
            />
            <Metric
              label="Overtime hours"
              value={number(data.workforce.overtime)}
              note="Approved attendance only"
              icon={<UsersRound size={17} />}
            />
            <Metric
              label="Approved payroll"
              value={
                data.permissions.payroll
                  ? money(data.workforce.payroll, true)
                  : "Restricted"
              }
              note="Payroll periods intersecting selected dates"
              icon={<Wallet size={17} />}
            />
          </div>
          <section className="panel">
            <div className="panel-heading">
              <h2>Assigned follow-ups</h2>
              <Link href="/tasks" className="text-link">
                Open tasks <ArrowUpRight size={14} />
              </Link>
            </div>
            {data.tasks.length ? (
              <div className="table-scroll progress-register">
                <table>
                  <thead>
                    <tr>
                      <th>Task</th>
                      <th>Owner</th>
                      <th>Due</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.tasks.map((t) => (
                      <tr
                        key={t.id}
                        onClick={() => open(t.id)}
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") open(t.id);
                        }}
                      >
                        <td>{String(t.name)}</td>
                        <td>{String(t.assigneeName)}</td>
                        <td className={t.overdue ? "overrun" : ""}>
                          {displayDate(t.dueDate)}
                        </td>
                        <td>
                          {String(t.state)}
                          {t.overdue ? " · Overdue" : ""}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty title="No follow-ups assigned" />
            )}
          </section>
        </>
      )}
    </>
  );
}
