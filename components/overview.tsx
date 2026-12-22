"use client";
import Link from "next/link";
import { expenseCategory } from "@/lib/expense-entry";
import {
  ArrowUpRight,
  ArrowRight,
  Banknote,
  CircleCheck,
  Clock3,
  HardHat,
  Layers3,
  MapPin,
  Package,
  TriangleAlert,
  TrendingUp,
  Wallet,
} from "lucide-react";
import {
  type Snapshot,
  type ERPRecord,
  money,
  number,
  approved,
  today,
  can,
} from "@/lib/config";
import {
  completion,
  quantity,
  balance,
  spend,
  displayDate,
} from "@/lib/metrics";
import { plannedCompletion } from "@/lib/planning";
import { canReviewNow } from "@/lib/approval-shared";
import { Metric, Badge, Avatar, Empty } from "./ui";
export function ProgressChart({
  all,
  start,
  end,
}: {
  all: ERPRecord[];
  start: string;
  end: string;
  workspace: Snapshot["workspace"];
}) {
  const points = Array.from({ length: 9 }, (_, i) => {
    const s = new Date(start + "T12:00:00Z").getTime(),
      e = new Date(end + "T12:00:00Z").getTime();
    const date = new Date(s + ((e - s) * i) / 8).toISOString().slice(0, 10);
    return {
      date,
      actual: completion(all, date),
      planned: plannedCompletion(all, date),
    };
  });
  const max = Math.max(
    60,
    Math.ceil(
      Math.max(...points.map((p) => Math.max(p.actual, p.planned))) / 20,
    ) * 20,
  );
  const xy = (value: number, i: number) =>
    `${54 + i * 69},${195 - (value / max) * 165}`;
  const actual = points.map((p, i) => xy(p.actual, i)).join(" "),
    planned = points.map((p, i) => xy(p.planned, i)).join(" ");
  return (
    <div className="line-chart">
      <svg
        viewBox="0 0 635 235"
        role="img"
        aria-label={`Planned and approved value-weighted physical completion from ${start} to ${end}`}
      >
        <defs>
          <linearGradient id="chart-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-line)" stopOpacity=".11" />
            <stop offset="100%" stopColor="var(--chart-line)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 1, 2, 3].map((i) => (
          <g key={i}>
            <line
              x1="54"
              x2="606"
              y1={195 - i * 55}
              y2={195 - i * 55}
              stroke="var(--border)"
              strokeDasharray="3 4"
            />
            <text x="4" y={199 - i * 55}>
              {Math.round((max * i) / 3)}%
            </text>
          </g>
        ))}
        <polygon points={`54,195 ${actual} 606,195`} fill="url(#chart-fill)" />
        <polyline
          points={planned}
          fill="none"
          stroke="var(--muted)"
          strokeWidth="1.7"
          strokeDasharray="5 5"
        />
        <polyline
          points={actual}
          fill="none"
          stroke="var(--chart-line)"
          strokeWidth="2.5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {points
          .filter((_, i) => i % 2 === 0)
          .map((p, i) => (
            <text key={p.date} x={54 + i * 138} y="224" textAnchor="middle">
              {new Date(p.date + "T12:00:00Z").toLocaleDateString("en-GB", {
                day: "numeric",
                month: "short",
              })}
            </text>
          ))}
        <circle
          cx="606"
          cy={195 - (points[8].actual / max) * 165}
          r="4.5"
          fill="var(--chart-line)"
          stroke="var(--surface)"
          strokeWidth="2"
        />
      </svg>
    </div>
  );
}
export function Overview({
  snapshot,
  site,
  start,
  end,
  onOpen,
  onCreate,
}: {
  snapshot: Snapshot;
  site: string;
  start: string;
  end: string;
  onOpen: (r: ERPRecord) => void;
  onCreate: (module: ERPRecord["module"]) => void;
}) {
  const all = snapshot.records.filter(
    (r) =>
      site === "all" ||
      r.siteId === site ||
      ["inventory", "sites"].includes(r.module),
  );
  const inPeriod = (r: ERPRecord) =>
    String(r.data.date || r.createdAt.slice(0, 10)) >= start &&
    String(r.data.date || r.createdAt.slice(0, 10)) <= end;
  const period = all.filter(inPeriod),
    cost = spend(period),
    totalCost = spend(all),
    pct = completion(all, end);
  const sites = all.filter(
    (r) => r.module === "sites" && (site === "all" || r.id === site),
  );
  const pending = all.filter((r) => canReviewNow(snapshot.user, r));
  const staff = all.filter(
    (r) => r.module === "staff" && approved(r) && r.data.state === "Active",
  );
  const present = all.filter(
    (r) =>
      r.module === "attendance" &&
      approved(r) &&
      r.data.date === today() &&
      ["Present", "Half-day", "Off-site"].includes(String(r.data.state)),
  );
  const materials = all.filter((r) => r.module === "inventory");
  const low = materials.flatMap((item) =>
    sites
      .filter(
        (s) => balance(item.id, s.id, all) <= Number(item.data.reorderLevel),
      )
      .map((s) => ({ item, site: s, quantity: balance(item.id, s.id, all) })),
  );
  const work = all.filter((r) => r.module === "boq" && r.status === "Approved");
  const expenses = period.filter((r) => r.module === "expenses").slice(0, 5);
  const categories = period
    .filter((r) => r.module === "expenses" && approved(r))
    .reduce(
      (acc, r) => {
        const key = expenseCategory(r.data.category);
        acc[key] = (acc[key] || 0) + Number(r.data.amount);
        return acc;
      },
      {} as Record<string, number>,
    );
  const categoryRows = Object.entries(categories).sort((a, b) => b[1] - a[1]);
  const finance = can(snapshot.user, "expenses", "view");
  return (
    <>
      <div className="overview-banner">
        <div className="banner-project">
          <span className="project-symbol">
            <Layers3 size={22} strokeWidth={1.6} />
          </span>
          <div>
            <div className="project-title">
              {snapshot.workspace.project}
              <span className="badge badge-active">
                <i />
                Active project
              </span>
            </div>
            <div className="project-meta">
              <span>
                <MapPin size={12} />
                {snapshot.workspace.location || "Project workspace"}
              </span>
              <span>{snapshot.workspace.reference}</span>
              <span>{sites.length} work fronts</span>
            </div>
          </div>
        </div>
        <Link href="/settings" className="text-link">
          Project details <ArrowUpRight size={15} />
        </Link>
      </div>
      <div className="metrics-grid">
        <Metric
          label="Project budget"
          value={
            finance
              ? money(snapshot.workspace.budget, true)
              : number(work.length) + " items"
          }
          note={
            finance
              ? `${money(snapshot.workspace.budget - totalCost, true)} remaining`
              : "Approved BOQ scope"
          }
          icon={<Wallet size={17} />}
        />
        <Metric
          label="Approved expenses"
          value={finance ? money(cost, true) : "Restricted"}
          note={
            finance
              ? `${money(spend(period, true), true)} paid in period`
              : "Finance access required"
          }
          icon={<Banknote size={17} />}
        />
        <Metric
          label="Overall progress"
          value={`${number(pct)}%`}
          note="Value-weighted · approved quantities"
          icon={<TrendingUp size={17} />}
        />
        <Metric
          label="Active workforce"
          value={number(staff.length)}
          note={`${present.length} approved present today`}
          icon={<HardHat size={17} />}
        />
      </div>
      <div className="dashboard-main-grid">
        <section className="panel progress-panel">
          <div className="panel-heading">
            <div>
              <h2>
                Project performance{" "}
                <span className="subtle-tag">Physical progress</span>
              </h2>
              <p>Approved delivery against the baseline schedule.</p>
            </div>
            <Link
              href="/progress"
              className="icon-button"
              aria-label="View progress report"
            >
              <ArrowUpRight size={17} />
            </Link>
          </div>
          <div className="chart-legend">
            <span>
              <i className="legend-dot actual" />
              Actual progress
            </span>
            <span>
              <i className="legend-dot planned" />
              Planned baseline
            </span>
            <span className="chart-period">
              {displayDate(start)} – {displayDate(end)}
            </span>
          </div>
          <ProgressChart
            all={all}
            start={start}
            end={end}
            workspace={snapshot.workspace}
          />
          <div className="chart-footer">
            <span>
              <CircleCheck size={13} />
              Approved quantities only · Weighted by BOQ value
            </span>
            <Link href="/progress">
              View source records <ArrowRight size={13} />
            </Link>
          </div>
        </section>
        <section className="panel attention-panel">
          <div className="panel-heading">
            <div>
              <h2>Needs your attention</h2>
              <p>A few things to keep moving.</p>
            </div>
            <span className="count-pill">{pending.length + low.length}</span>
          </div>
          <Link href="/approvals" className="attention-item">
            <span className="attention-icon amber">
              <Clock3 size={19} />
            </span>
            <div>
              <strong>{pending.length} pending approvals</strong>
              <p>Reports, expenses, and site requests</p>
            </div>
            <ArrowUpRight size={15} />
          </Link>
          <Link href="/inventory" className="attention-item">
            <span className="attention-icon orange">
              <Package size={19} />
            </span>
            <div>
              <strong>{low.length} low-stock alerts</strong>
              <p>Materials at or below reorder level</p>
            </div>
            <ArrowUpRight size={15} />
          </Link>
          <Link href="/daily-reports" className="attention-item">
            <span className="attention-icon gray">
              <HardHat size={19} />
            </span>
            <div>
              <strong>
                {
                  all.filter(
                    (r) => r.module === "daily-reports" && r.status === "Draft",
                  ).length
                }{" "}
                reports in draft
              </strong>
              <p>Ready to review and submit</p>
            </div>
            <ArrowUpRight size={15} />
          </Link>
          <div className="attention-note">
            <ShieldIcon />A little oversight goes a long way.
            <br />
            Keep your project on solid ground.
          </div>
          <Link className="button secondary full-width" href="/approvals">
            Open approval inbox <ArrowRight size={14} />
          </Link>
        </section>
      </div>
      <div className="dashboard-bottom-grid">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>Work in progress</h2>
              <p>Your scope, measured in real quantities.</p>
            </div>
            <Link className="text-link" href="/boq">
              View BOQ <ArrowUpRight size={14} />
            </Link>
          </div>
          <div className="work-list">
            {work.slice(0, 4).map((r, i) => {
              const q = quantity(r.id, all, end),
                p = (q / Number(r.data.target)) * 100;
              return (
                <button
                  className="work-row"
                  key={r.id}
                  onClick={() => onOpen(r)}
                >
                  <div className="work-row-top">
                    <span className="work-index">0{i + 1}</span>
                    <strong>{String(r.data.name)}</strong>
                    <b>{number(p)}%</b>
                  </div>
                  <div className="progress-track">
                    <i style={{ width: `${Math.min(100, p)}%` }} />
                  </div>
                  <div className="work-row-bottom">
                    <span>
                      {number(q)}{" "}
                      <em>
                        / {number(r.data.target)} {String(r.data.unit)}
                      </em>
                    </span>
                    <span>
                      {number(Math.max(0, Number(r.data.target) - q))}{" "}
                      {String(r.data.unit)} remaining
                    </span>
                  </div>
                </button>
              );
            })}
            {!work.length && (
              <Empty
                title="Your scope starts here"
                description="Add and approve BOQ items to measure progress."
                action={
                  can(snapshot.user, "boq", "create") && (
                    <button
                      className="button secondary"
                      onClick={() => onCreate("boq")}
                    >
                      Add work item
                    </button>
                  )
                }
              />
            )}
          </div>
        </section>
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>Expense breakdown</h2>
              <p>Approved spend in the selected period.</p>
            </div>
            <Link
              href="/expenses"
              className="icon-button"
              aria-label="View expenses"
            >
              <ArrowUpRight size={17} />
            </Link>
          </div>
          {finance && categoryRows.length ? (
            <div className="expense-breakdown">
              <div className="breakdown-total">
                <span>Total approved</span>
                <strong>{money(cost)}</strong>
              </div>
              <div className="stacked-bar">
                {categoryRows.map(([c, v], i) => (
                  <button
                    key={c}
                    title={`${c}: ${money(v)}`}
                    onClick={() => {
                      const r = period.find(
                        (r) =>
                          r.module === "expenses" &&
                          expenseCategory(r.data.category) === c &&
                          approved(r),
                      );
                      if (r) onOpen(r);
                    }}
                    style={{
                      width: `${(v / cost) * 100}%`,
                      background: `var(--segment-${i % 5})`,
                    }}
                  />
                ))}
              </div>
              <div className="category-list">
                {categoryRows.slice(0, 5).map(([c, v], i) => (
                  <div key={c}>
                    <span>
                      <i style={{ background: `var(--segment-${i % 5})` }} />
                      {c}
                    </span>
                    <strong>
                      {money(v, true)}
                      <small>{Math.round((v / cost) * 100)}%</small>
                    </strong>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <Empty
              title={
                finance ? "No approved expenses" : "Finance overview restricted"
              }
              description={
                finance
                  ? "Approved expenses will appear here."
                  : "Your role controls access to financial records."
              }
            />
          )}
        </section>
      </div>
      <section className="panel recent-panel">
        <div className="panel-heading">
          <div>
            <h2>
              Recent expenses{" "}
              <span className="subtle-tag">
                {period.filter((r) => r.module === "expenses").length} in period
              </span>
            </h2>
            <p>A clear trail from site activity to project costs.</p>
          </div>
          <Link href="/expenses" className="text-link">
            View all expenses <ArrowRight size={14} />
          </Link>
        </div>
        {expenses.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Expense / payee</th>
                  <th>Category</th>
                  <th>Date</th>
                  <th>Status</th>
                  <th className="align-right">Amount</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {expenses.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => onOpen(r)}
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") onOpen(r);
                    }}
                  >
                    <td>
                      <div className="cell-person">
                        <Avatar
                          name={String(
                            r.data.vendor || r.data.description || "Expense",
                          )}
                        />
                        <div>
                          <strong>{String(r.data.description)}</strong>
                          {r.data.vendor ? (
                            <small>{String(r.data.vendor)}</small>
                          ) : null}
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className="category-tag">
                        {expenseCategory(r.data.category)}
                      </span>
                    </td>
                    <td>{displayDate(r.data.date)}</td>
                    <td>
                      <Badge status={r.status} />
                    </td>
                    <td className="align-right strong">
                      {money(r.data.amount)}
                    </td>
                    <td>
                      <ArrowUpRight size={14} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title="No expenses in this period"
            description="Capture an expense to start your cost ledger."
          />
        )}
      </section>
      <div className="workspace-footnote">
        <span className="live-dot" />
        One workspace. Every detail connected.
        <span>All times Africa/Lagos · Currency NGN (₦)</span>
      </div>
    </>
  );
}
function ShieldIcon() {
  return (
    <span className="shield-decoration">
      <TriangleAlert size={15} />
    </span>
  );
}
