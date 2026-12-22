"use client";
import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  LayoutDashboard,
  MapPinned,
  ListChecks,
  ClipboardList,
  TrendingUp,
  ReceiptText,
  Package,
  ArrowLeftRight,
  UsersRound,
  CalendarCheck,
  Banknote,
  ShoppingCart,
  FolderOpen,
  Settings2,
  ShieldCheck,
  History,
  Bell,
  Search,
  ChevronsUpDown,
  Plus,
  Sun,
  Moon,
  LogOut,
  ArrowRight,
  ArrowUpRight,
  Download,
  Menu,
  X,
  Wallet,
  HardHat,
  Truck,
  FileBarChart2,
  CloudCheck,
  CloudOff,
  RefreshCw,
  LoaderCircle,
  Check,
} from "lucide-react";
import {
  type Snapshot,
  type ERPRecord,
  type ModuleKey,
  modules,
  moduleKeys,
  number,
  can,
  approved,
  today,
} from "@/lib/config";
import { quantity, completion, displayDate } from "@/lib/metrics";
import { Brand, Avatar, Badge, Modal, Empty, api } from "./ui";
import { Overview, ProgressChart } from "./overview";
import { ModuleTable } from "./module-table";
import { RecordEditor, type QueuedDraft } from "./record-editor";
import { RecordDetail } from "./record-detail";
import { Analytics } from "./analytics";
import { OperationsPanel } from "./operations-panel";
import { ReportCenter } from "./report-center";
import { OfflineConflict } from "./offline-conflict";
import {
  cacheOfflineContext,
  forgetOfflineContext,
  patchQueue,
  readQueue,
  syncOfflineDraft,
  removeOfflineFiles,
} from "@/lib/offline";
import { canReviewNow } from "@/lib/approval-shared";
import { Settings, Team } from "./settings";
import { InstallAppButton } from "./pwa-provider";
const navGroups = [
  {
    title: "WORKSPACE",
    items: [
      { id: "overview", label: "Overview", icon: LayoutDashboard },
      { id: "sites", label: "Sites & work fronts", icon: MapPinned },
      { id: "boq", label: "BOQ & work items", icon: ListChecks },
      { id: "daily-reports", label: "Daily reports", icon: ClipboardList },
      { id: "progress", label: "Progress", icon: TrendingUp },
      { id: "targets", label: "Production targets", icon: CalendarCheck },
      { id: "tasks", label: "Tasks & follow-ups", icon: ListChecks },
    ],
  },
  {
    title: "FINANCE",
    items: [
      { id: "expenses", label: "Expenses", icon: ReceiptText },
      { id: "budgets", label: "Budgets & cost codes", icon: Wallet },
      { id: "vendors", label: "Suppliers & vendors", icon: ShoppingCart },
      { id: "advances", label: "Cash advances", icon: Wallet },
      { id: "procurement", label: "Procurement", icon: ShoppingCart },
      { id: "requests", label: "Purchase requests", icon: ShoppingCart },
    ],
  },
  {
    title: "RESOURCES",
    items: [
      { id: "inventory", label: "Inventory", icon: Package },
      { id: "stock", label: "Stock movements", icon: ArrowLeftRight },
      { id: "stores", label: "Stores & locations", icon: MapPinned },
      { id: "stock-counts", label: "Stock counts", icon: ClipboardList },
      { id: "norms", label: "Usage norms", icon: ListChecks },
      {
        id: "resource-transfers",
        label: "Resource transfers",
        icon: ArrowLeftRight,
      },
      { id: "equipment", label: "Equipment & plant", icon: Truck },
    ],
  },
  {
    title: "PEOPLE",
    items: [
      { id: "staff", label: "Staff & ID cards", icon: UsersRound },
      { id: "attendance", label: "Attendance", icon: CalendarCheck },
      { id: "payroll", label: "Payroll", icon: Banknote },
      {
        id: "payroll-adjustments",
        label: "Payroll adjustments",
        icon: Banknote,
      },
    ],
  },
  {
    title: "MANAGEMENT",
    items: [
      { id: "approvals", label: "Approvals", icon: ShieldCheck },
      { id: "documents", label: "Documents", icon: FolderOpen },
      { id: "reports", label: "Reports & exports", icon: FileBarChart2 },
    ],
  },
];
const commonScreens = new Set([
  "overview",
  "daily-reports",
  "expenses",
  "stock",
  "attendance",
  "tasks",
  "approvals",
  "reports",
]);
const plainLabels: Record<string, string> = {
  "daily-reports": "Daily work",
  stock: "Materials & stock",
  boq: "Work items",
  sites: "Sites",
  procurement: "Orders",
  requests: "Purchase requests",
  inventory: "Material list",
  budgets: "Budgets",
  vendors: "Suppliers",
  norms: "Material standards",
  targets: "Work targets",
  "resource-transfers": "Move people & equipment",
};
const pageInfo: Record<string, { title: string; description: string }> = {
  operations: {
    title: "Administration",
    description:
      "Approval routes, stock valuation, payroll rules, and project closeout.",
  },
  analytics: {
    title: "Insights",
    description:
      "Reconcile delivery, costs, stock, and people against their source records.",
  },
  overview: {
    title: "Project overview",
    description: "The bigger picture. Every detail, connected.",
  },
  progress: {
    title: "Progress & delivery",
    description:
      "From approved daily quantities to measurable project delivery.",
  },
  approvals: {
    title: "Approval inbox",
    description: "Review the details. Keep good work moving.",
  },
  reports: {
    title: "Reports & exports",
    description: "The full picture, ready to share with the right people.",
  },
  settings: {
    title: "Settings",
    description: "Shape your workspace around the way your team works.",
  },
  users: {
    title: "Team & permissions",
    description: "The right access. For every person, on every site.",
  },
  audit: {
    title: "Audit trail",
    description: "An accountable record of every material change.",
  },
  notifications: {
    title: "Notifications",
    description: "Stay connected to what needs your attention.",
  },
};
export function WorkspaceApp({
  initial,
  active,
}: {
  initial: Snapshot;
  active: string;
}) {
  const router = useRouter();
  const [snapshot, setSnapshot] = useState(initial),
    [site, setSite] = useState("all"),
    [range, setRange] = useState("30"),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(today()),
    [mobile, setMobile] = useState(false),
    [theme, setTheme] = useState("light"),
    [search, setSearch] = useState(""),
    [toastMessage, setToastMessage] = useState(""),
    [editor, setEditor] = useState<{
      module: ModuleKey;
      existing?: ERPRecord;
      queued?: QueuedDraft;
    } | null>(null),
    [detail, setDetail] = useState<ERPRecord | null>(null),
    [queue, setQueue] = useState<QueuedDraft[]>([]),
    [showQueue, setShowQueue] = useState(false),
    [syncing, setSyncing] = useState(false),
    [online, setOnline] = useState(true),
    [subtab, setSubtab] = useState("Overview");
  const [conflict, setConflict] = useState<{
    draft: QueuedDraft;
    latest: ERPRecord;
  } | null>(null);
  const syncingRef = useRef(false),
    searchRef = useRef<HTMLInputElement>(null);
  const user = snapshot.user;
  const [screenFilter, setScreenFilter] = useState("");
  const queueKey = `etecton-drafts:${user.id}`;
  const notify = useCallback((message: string) => {
    setToastMessage(message);
  }, []);
  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(""), 4500);
    return () => clearTimeout(timer);
  }, [toastMessage]);
  const refresh = useCallback(async () => {
    try {
      setSnapshot(await api("/api/records"));
    } catch (e) {
      if ((e as { status?: number }).status === 401) router.refresh();
      else throw e;
    }
  }, [router]);
  async function storeQueue(next: QueuedDraft[]) {
    setQueue(await patchQueue(user.id, queue, next));
  }
  const sync = useCallback(async () => {
    if (syncingRef.current || !navigator.onLine) return;
    syncingRef.current = true;
    setSyncing(true);
    try {
      const drafts: QueuedDraft[] = JSON.parse(
          localStorage.getItem(queueKey) || "[]",
        ),
        remaining: QueuedDraft[] = [];
      for (const draft of drafts) {
        try {
          await syncOfflineDraft(user.id, draft, api);
        } catch (e) {
          remaining.push({ ...draft, error: (e as Error).message });
        }
      }
      setQueue(await patchQueue(user.id, drafts, remaining));
      if (drafts.length > remaining.length) {
        await refresh();
        notify(
          `${drafts.length - remaining.length} offline drafts synced for review.`,
        );
      }
    } finally {
      setSyncing(false);
      syncingRef.current = false;
    }
  }, [queueKey, user.id, refresh, notify]);
  useEffect(() => {
    const init = () => {
      const saved =
        localStorage.getItem("etecton-theme") ||
        (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
      setTheme(saved);
      document.documentElement.dataset.theme = saved;
      setQueue(JSON.parse(localStorage.getItem(queueKey) || "[]"));
      setOnline(navigator.onLine);
    };
    queueMicrotask(init);
    const storage = (event: StorageEvent) => {
      if (event.key === queueKey) setQueue(readQueue(user.id));
    };
    window.addEventListener("storage", storage);
    const update = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine) void sync();
    };
    const keyboard = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        searchRef.current?.focus();
      }
      if (e.key === "Escape") setSearch("");
    };
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    window.addEventListener("keydown", keyboard);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
      window.removeEventListener("keydown", keyboard);
      window.removeEventListener("storage", storage);
    };
  }, [queueKey, user.id, sync]);
  useEffect(() => {
    if (localStorage.getItem(`etecton-offline-enabled:${user.id}`) === "true")
      void cacheOfflineContext(snapshot).catch(() => {});
  }, [snapshot, user.id]);
  const date = today();
  const end = range === "custom" ? to : date;
  const start =
    range === "custom"
      ? from || date
      : range === "all"
        ? snapshot.workspace.startDate
        : range === "month"
          ? date.slice(0, 8) + "01"
          : new Date(
              Date.parse(date + "T12:00:00Z") - (Number(range) - 1) * 86400000,
            )
              .toISOString()
              .slice(0, 10);
  const info = modules[active as ModuleKey] || pageInfo[active];
  const sites = snapshot.records.filter((r) => r.module === "sites");
  const all = snapshot.records.filter(
    (r) =>
      site === "all" ||
      r.siteId === site ||
      ["inventory", "sites"].includes(r.module),
  );
  const period = all.filter(
    (r) =>
      !r.data.date ||
      (String(r.data.date) >= start && String(r.data.date) <= end),
  );
  const pending = all.filter((r) => canReviewNow(user, r));
  const searchResults = search
    ? snapshot.records
        .filter((r) =>
          `${r.reference} ${JSON.stringify(r.data)}`
            .toLowerCase()
            .includes(search.toLowerCase()),
        )
        .slice(0, 7)
    : [];
  const allowed = (id: string) =>
    id === "overview" ||
    id === "reports" ||
    id === "analytics" ||
    (id === "operations" && user.role === "Admin") ||
    id === "approvals" ||
    (id === "progress" && can(user, "boq", "view")) ||
    (moduleKeys.includes(id as ModuleKey) &&
      can(user, id as ModuleKey, "view"));
  const canView =
    allowed(active) ||
    (["settings", "operations", "users", "audit", "notifications"].includes(
      active,
    ) &&
      (active !== "audit" || user.role === "Admin"));
  function create(module: ModuleKey) {
    setDetail(null);
    setEditor({ module });
  }
  function toggleTheme() {
    const value = theme === "light" ? "dark" : "light";
    setTheme(value);
    localStorage.setItem("etecton-theme", value);
    document.documentElement.dataset.theme = value;
  }
  async function signOut() {
    await api("/api/system", { action: "logout" });
    forgetOfflineContext();
    router.refresh();
    router.push("/");
  }
  return (
    <div className="app-frame">
      <aside className={`sidebar ${mobile ? "sidebar-open" : ""}`}>
        <div className="sidebar-brand">
          <Link href="/" aria-label="E-Tecton home">
            <Brand />
          </Link>
          <button
            className="icon-button mobile-close"
            onClick={() => {
              setMobile(false);
              setScreenFilter("");
            }}
            aria-label="Close navigation"
          >
            <X size={18} />
          </button>
        </div>
        <div className="workspace-switcher">
          <span className="workspace-monogram">
            {snapshot.workspace.company.slice(0, 1)}
          </span>
          <div>
            <strong>{snapshot.workspace.company}</strong>
            <small>Company workspace</small>
          </div>
          <ChevronsUpDown size={14} />
        </div>
        <div className="sidebar-navigation">
          <div className="nav-group">
            <span className="nav-label">DAILY WORK</span>
            {navGroups
              .flatMap((group) => group.items)
              .filter((item) => commonScreens.has(item.id) && allowed(item.id))
              .map(({ id, label, icon: Icon }) => (
                <Link
                  key={id}
                  href={id === "overview" ? "/" : `/${id}`}
                  className={`nav-item ${active === id ? "active" : ""}`}
                  aria-current={active === id ? "page" : undefined}
                  onClick={() => {
                    setMobile(false);
                    setScreenFilter("");
                  }}
                >
                  <Icon size={17} strokeWidth={1.65} />
                  <span>{plainLabels[id] || label}</span>
                  {id === "approvals" && pending.length > 0 && (
                    <b>{pending.length}</b>
                  )}
                </Link>
              ))}
          </div>
          <details
            className="more-navigation"
            key={active}
            open={!commonScreens.has(active)}
          >
            <summary>
              More tools <Plus size={14} />
            </summary>
            <label className="screen-finder">
              <Search size={14} />
              <input
                aria-label="Find a screen"
                placeholder="Find a screen…"
                value={screenFilter}
                onChange={(event) => setScreenFilter(event.target.value)}
              />
            </label>
            {navGroups.map((group) => {
              const items = group.items.filter(
                (item) =>
                  allowed(item.id) &&
                  !commonScreens.has(item.id) &&
                  `${item.label} ${plainLabels[item.id] || ""}`
                    .toLowerCase()
                    .includes(screenFilter.toLowerCase()),
              );
              return (
                items.length > 0 && (
                  <div className="nav-group" key={group.title}>
                    <span className="nav-label">{group.title}</span>
                    {items.map(({ id, label, icon: Icon }) => (
                      <Link
                        key={id}
                        href={id === "overview" ? "/" : `/${id}`}
                        className={`nav-item ${active === id ? "active" : ""}`}
                        onClick={() => {
                          setMobile(false);
                          setScreenFilter("");
                        }}
                      >
                        <Icon size={17} strokeWidth={1.65} />
                        <span>{plainLabels[id] || label}</span>
                        {id === "approvals" && pending.length > 0 && (
                          <b>{pending.length}</b>
                        )}
                      </Link>
                    ))}
                  </div>
                )
              );
            })}
          </details>
        </div>
        <div className="sidebar-bottom">
          <InstallAppButton className="nav-item pwa-nav-install" />
          <Link
            href="/analytics"
            className={`nav-item ${active === "analytics" ? "active" : ""}`}
          >
            <FileBarChart2 size={17} />
            Operational analytics
          </Link>
          {user.role === "Admin" && (
            <Link
              href="/operations"
              className={`nav-item ${active === "operations" ? "active" : ""}`}
            >
              <ShieldCheck size={17} />
              Operations policies
            </Link>
          )}
          <div className="workspace-health">
            <span className="live-dot" />
            <span>{online ? "Workspace connected" : "Working offline"}</span>
            <button
              className="icon-button"
              onClick={() => setShowQueue(true)}
              aria-label="Offline drafts"
            >
              {online ? <CloudCheck size={15} /> : <CloudOff size={15} />}
            </button>
          </div>
          <Link
            href="/users"
            className={`nav-item ${active === "users" ? "active" : ""}`}
          >
            <UsersRound size={17} />
            Team & permissions
          </Link>
          <Link
            href="/settings"
            className={`nav-item ${active === "settings" ? "active" : ""}`}
          >
            <Settings2 size={17} />
            Settings
          </Link>
          {user.role === "Admin" && (
            <Link
              href="/audit"
              className={`nav-item ${active === "audit" ? "active" : ""}`}
            >
              <History size={17} />
              Audit trail
            </Link>
          )}
          <div className="sidebar-user">
            <Avatar name={user.name} />
            <div>
              <strong>{user.name}</strong>
              <small>{user.role}</small>
            </div>
            <button
              className="icon-button"
              onClick={signOut}
              aria-label="Sign out"
              title={
                queue.length
                  ? "Drafts on this device remain available at next sign-in"
                  : "Sign out"
              }
            >
              <LogOut size={15} />
            </button>
          </div>
        </div>
      </aside>
      {mobile && (
        <button
          className="sidebar-overlay"
          aria-label="Close navigation"
          onClick={() => {
            setMobile(false);
            setScreenFilter("");
          }}
        />
      )}
      <div className="main-frame">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button mobile-menu"
              aria-label="Open navigation"
              onClick={() => setMobile(true)}
            >
              <Menu size={19} />
            </button>
            <span>Workspace</span>
            <span className="breadcrumb-slash">/</span>
            <strong>{info.title}</strong>
          </div>
          <div className="topbar-actions">
            <div className="global-search">
              <Search size={15} />
              <input
                ref={searchRef}
                aria-label="Search workspace"
                placeholder="Search anything…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <kbd>Ctrl K</kbd>
              {search && (
                <div className="search-results">
                  {searchResults.length ? (
                    searchResults.map((r) => (
                      <button
                        key={r.id}
                        onClick={() => {
                          setDetail(r);
                          setSearch("");
                        }}
                      >
                        <span>{modules[r.module].singular}</span>
                        <strong>
                          {String(
                            r.data.name || r.data.description || r.reference,
                          )}
                        </strong>
                        <small>{r.reference}</small>
                      </button>
                    ))
                  ) : (
                    <p>No records match “{search}”.</p>
                  )}
                </div>
              )}
            </div>
            <button
              className="icon-button theme-toggle"
              aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
              onClick={toggleTheme}
            >
              {theme === "light" ? <Moon size={17} /> : <Sun size={17} />}
            </button>
            <Link
              href="/notifications"
              className="icon-button notifications-button"
              aria-label="Notifications"
            >
              <Bell size={18} />
              {snapshot.notifications.some((n) => !n.read) && <i />}
            </Link>
            <div className="topbar-divider" />
            <Avatar name={user.name} size="small" />
          </div>
        </header>
        <main className="main-content">
          <div className="page-heading">
            <div>
              <div className="page-eyebrow">
                <span className="live-dot" />{" "}
                {active === "overview"
                  ? "YOUR PROJECT AT A GLANCE"
                  : "E-TECTON PROJECT WORKSPACE"}
              </div>
              <h1>{info.title}</h1>
              <p>{info.description}</p>
            </div>
            <div className="page-actions">
              {active === "overview" ? (
                <>
                  <Link className="button secondary" href="/reports">
                    <Download size={15} />
                    Export report
                  </Link>
                  {can(user, "expenses", "create") && (
                    <button
                      className="button primary"
                      onClick={() => create("expenses")}
                    >
                      <Plus size={16} />
                      Record expense
                    </button>
                  )}
                </>
              ) : moduleKeys.includes(active as ModuleKey) &&
                can(user, active as ModuleKey, "create") ? (
                <button
                  className="button primary"
                  onClick={() => create(active as ModuleKey)}
                >
                  <Plus size={16} />
                  Add {modules[active as ModuleKey].singular}
                </button>
              ) : null}
            </div>
          </div>
          {user.mustChangePassword && (
            <Link href="/settings" className="notice">
              <ShieldCheck size={17} />
              Change your temporary password in Settings to unlock workspace
              actions.
              <ArrowRight size={15} />
            </Link>
          )}
          {queue.length > 0 && (
            <button className="notice" onClick={() => setShowQueue(true)}>
              <CloudOff size={17} />
              {queue.length} draft{queue.length === 1 ? "" : "s"} stored on this
              device.{" "}
              {online
                ? "Review and sync"
                : "They’ll be ready to sync when you reconnect."}
              <ArrowRight size={15} />
            </button>
          )}
          {!["settings", "users", "audit", "notifications"].includes(
            active,
          ) && (
            <div className="context-bar">
              <div className="section-tabs">
                {active === "overview" ? (
                  ["Overview", "Site performance", "Recent activity"].map(
                    (t) => (
                      <button
                        className={subtab === t ? "selected" : ""}
                        key={t}
                        onClick={() => setSubtab(t)}
                      >
                        {t}
                      </button>
                    ),
                  )
                ) : (
                  <span className="scope-label">
                    {snapshot.workspace.reference}
                    <span>/</span>
                    {snapshot.workspace.project}
                  </span>
                )}
              </div>
              <div className="context-filters">
                <label className="filter-select">
                  <MapPinned size={14} />
                  <select
                    aria-label="Filter by site"
                    value={site}
                    onChange={(e) => setSite(e.target.value)}
                  >
                    <option value="all">All sites</option>
                    {sites.map((s) => (
                      <option key={s.id} value={s.id}>
                        {String(s.data.name)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="filter-select">
                  <CalendarCheck size={14} />
                  <select
                    aria-label="Date range"
                    value={range}
                    onChange={(e) => setRange(e.target.value)}
                  >
                    <option value="30">Last 30 days</option>
                    <option value="7">Last 7 days</option>
                    <option value="month">This month</option>
                    <option value="all">Project to date</option>
                    <option value="custom">Custom range</option>
                  </select>
                </label>
              </div>
              {range === "custom" && (
                <div className="custom-range">
                  <label>
                    From
                    <input
                      type="date"
                      value={from}
                      onChange={(e) => setFrom(e.target.value)}
                      max={to}
                    />
                  </label>
                  <label>
                    To
                    <input
                      type="date"
                      value={to}
                      onChange={(e) => setTo(e.target.value)}
                      min={from}
                    />
                  </label>
                </div>
              )}
            </div>
          )}
          {!canView ? (
            <Empty
              title="Access is restricted"
              description="Your company administrator can grant access to this module."
            />
          ) : active === "overview" ? (
            subtab === "Overview" ? (
              <Overview
                snapshot={snapshot}
                site={site}
                start={start}
                end={end}
                onOpen={setDetail}
                onCreate={create}
              />
            ) : subtab === "Site performance" ? (
              <div className="site-cards">
                {sites
                  .filter((s) => site === "all" || s.id === site)
                  .map((s) => {
                    const scoped = snapshot.records.filter(
                      (r) => r.siteId === s.id,
                    );
                    return (
                      <section className="panel site-card" key={s.id}>
                        <div className="site-card-icon">
                          <MapPinned size={24} />
                          <Badge status={String(s.data.state)} />
                        </div>
                        <h2>{String(s.data.name)}</h2>
                        <p>{String(s.data.location)}</p>
                        <div className="site-card-stats">
                          <span>
                            Physical progress
                            <strong>{number(completion(scoped, end))}%</strong>
                          </span>
                          <span>
                            Active staff
                            <strong>
                              {
                                scoped.filter(
                                  (r) =>
                                    r.module === "staff" &&
                                    r.data.state === "Active",
                                ).length
                              }
                            </strong>
                          </span>
                        </div>
                        <div className="progress-track">
                          <i
                            style={{
                              width: `${Math.min(100, completion(scoped, end))}%`,
                            }}
                          />
                        </div>
                        <button
                          className="text-link"
                          onClick={() => setDetail(s)}
                        >
                          View site details <ArrowUpRight size={14} />
                        </button>
                      </section>
                    );
                  })}
              </div>
            ) : (
              <section className="panel">
                <div className="panel-heading">
                  <h2>Recent project activity</h2>
                </div>
                <Activity records={period.slice(0, 30)} onOpen={setDetail} />
              </section>
            )
          ) : moduleKeys.includes(active as ModuleKey) ? (
            <ModuleTable
              key={active}
              module={active as ModuleKey}
              snapshot={snapshot}
              records={period}
              site={site}
              start={start}
              end={end}
              onOpen={setDetail}
              onCreate={() => create(active as ModuleKey)}
              onChanged={refresh}
            />
          ) : active === "progress" ? (
            <>
              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <h2>Planned vs. actual delivery</h2>
                    <p>
                      {displayDate(start)} – {displayDate(end)} · Approved,
                      value-weighted BOQ progress
                    </p>
                  </div>
                </div>
                <div className="chart-legend">
                  <span>
                    <i className="legend-dot actual" />
                    Actual
                  </span>
                  <span>
                    <i className="legend-dot planned" />
                    Linear schedule baseline
                  </span>
                </div>
                <ProgressChart
                  all={all}
                  start={start}
                  end={end}
                  workspace={snapshot.workspace}
                />
              </section>
              <section className="panel progress-register">
                <div className="panel-heading">
                  <h2>Quantity reconciliation</h2>
                  <a
                    className="button secondary"
                    href={`/api/export?module=progress&format=xlsx&site=${site}&from=${start}&to=${end}`}
                  >
                    <Download size={14} />
                    Excel report
                  </a>
                </div>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Work item</th>
                        <th>Unit</th>
                        <th>Target</th>
                        <th>Opening</th>
                        <th>In period</th>
                        <th>Cumulative</th>
                        <th>Remaining</th>
                        <th>Complete</th>
                      </tr>
                    </thead>
                    <tbody>
                      {all
                        .filter(
                          (r) => r.module === "boq" && r.status === "Approved",
                        )
                        .map((r) => {
                          const actual = quantity(r.id, all, end);
                          const opening = quantity(
                            r.id,
                            all,
                            new Date(
                              Date.parse(start + "T12:00:00Z") - 86400000,
                            )
                              .toISOString()
                              .slice(0, 10),
                          );
                          return (
                            <tr
                              key={r.id}
                              onClick={() => setDetail(r)}
                              tabIndex={0}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") setDetail(r);
                              }}
                            >
                              <td className="strong">{String(r.data.name)}</td>
                              <td>{String(r.data.unit)}</td>
                              <td>{number(r.data.target)}</td>
                              <td>{number(opening)}</td>
                              <td>{number(actual - opening)}</td>
                              <td>{number(actual)}</td>
                              <td>
                                {number(
                                  Math.max(0, Number(r.data.target) - actual),
                                )}
                              </td>
                              <td>
                                <span
                                  className={
                                    actual > Number(r.data.target)
                                      ? "overrun"
                                      : ""
                                  }
                                >
                                  {number(
                                    (actual / Number(r.data.target)) * 100,
                                  )}
                                  %
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              </section>
              <section className="panel">
                <div className="panel-heading">
                  <h2>Approved source reports</h2>
                  <span className="subtle-tag">
                    {
                      period.filter(
                        (r) => r.module === "daily-reports" && approved(r),
                      ).length
                    }{" "}
                    reports
                  </span>
                </div>
                <Activity
                  records={period
                    .filter((r) => r.module === "daily-reports" && approved(r))
                    .slice(0, 25)}
                  onOpen={setDetail}
                />
              </section>
            </>
          ) : active === "approvals" ? (
            <section className="panel">
              <div className="panel-heading">
                <div>
                  <h2>
                    Awaiting your review{" "}
                    <span className="subtle-tag">{pending.length}</span>
                  </h2>
                  <p>
                    Separate creators and approvers. Clear decisions and a
                    retained history.
                  </p>
                </div>
              </div>
              {pending.length ? (
                <Activity records={pending} onOpen={setDetail} />
              ) : (
                <Empty
                  title="You’re all caught up"
                  description="Submitted records you can approve will appear here."
                />
              )}
            </section>
          ) : active === "reports" ? (
            <Reports snapshot={snapshot} site={site} start={start} end={end} />
          ) : active === "operations" ? (
            <OperationsPanel
              snapshot={snapshot}
              onChanged={refresh}
              toast={notify}
            />
          ) : active === "analytics" ? (
            <Analytics
              snapshot={snapshot}
              site={site}
              start={start}
              end={end}
              onOpen={setDetail}
            />
          ) : active === "settings" ? (
            <Settings snapshot={snapshot} onChanged={refresh} toast={notify} />
          ) : active === "users" ? (
            <Team snapshot={snapshot} onChanged={refresh} toast={notify} />
          ) : active === "audit" ? (
            <section className="panel">
              <div className="panel-heading">
                <div>
                  <h2>Material changes & decisions</h2>
                  <p>
                    Latest 500 events · before/after values available on each
                    event.
                  </p>
                </div>
              </div>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>When</th>
                      <th>Actor</th>
                      <th>Action</th>
                      <th>Module</th>
                      <th>Record / details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {snapshot.audit.map((event) => (
                      <tr key={event.id}>
                        <td>
                          {new Date(event.createdAt).toLocaleString("en-GB", {
                            timeZone: "Africa/Lagos",
                          })}
                        </td>
                        <td>
                          {snapshot.users.find((u) => u.id === event.actor)
                            ?.name || "System"}
                        </td>
                        <td className="strong">{event.action}</td>
                        <td>
                          {modules[event.module as ModuleKey]?.title ||
                            event.module}
                        </td>
                        <td>
                          <details>
                            <summary className="text-link">View event</summary>
                            <pre className="audit-detail">
                              {JSON.stringify(
                                JSON.parse(event.detail),
                                null,
                                2,
                              )}
                            </pre>
                          </details>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : active === "notifications" ? (
            <section className="panel">
              <div className="panel-heading">
                <h2>Your notifications</h2>
                <button
                  className="button secondary"
                  onClick={async () => {
                    await api("/api/system", { action: "read-notifications" });
                    await refresh();
                  }}
                >
                  <Check size={14} />
                  Mark all read
                </button>
              </div>
              {snapshot.notifications.length ? (
                snapshot.notifications.map((n) => (
                  <Link
                    key={n.id}
                    href={`/${n.module}`}
                    className={`notification-row ${!n.read ? "unread" : ""}`}
                  >
                    <Bell size={18} />
                    <div>
                      <strong>{n.title}</strong>
                      <p>{n.body}</p>
                      <small>{displayDate(n.createdAt)}</small>
                    </div>
                    <ArrowUpRight size={15} />
                  </Link>
                ))
              ) : (
                <Empty
                  title="All quiet on site"
                  description="Approval requests and returned records will appear here."
                />
              )}
            </section>
          ) : null}
        </main>
      </div>
      <nav className="mobile-app-nav" aria-label="Quick navigation">
        {[
          { id: "overview", label: "Home", icon: LayoutDashboard },
          { id: "daily-reports", label: "Work", icon: ClipboardList },
          { id: "expenses", label: "Expenses", icon: ReceiptText },
          { id: "attendance", label: "Attendance", icon: CalendarCheck },
        ]
          .filter((item) => allowed(item.id))
          .map(({ id, label, icon: Icon }) => (
            <Link
              key={id}
              href={id === "overview" ? "/" : `/${id}`}
              aria-current={active === id ? "page" : undefined}
            >
              <Icon size={19} />
              <span>{label}</span>
            </Link>
          ))}
        <button type="button" onClick={() => setMobile(true)}>
          <Menu size={19} />
          <span>More</span>
        </button>
      </nav>
      {toastMessage && (
        <div className="toast" role="status">
          <Check size={16} />
          {toastMessage}
        </div>
      )}
      {editor && (
        <RecordEditor
          module={editor.module}
          existing={editor.existing}
          initialDraft={editor.queued}
          forceOffline={!!editor.queued?.recordId}
          snapshot={snapshot}
          selectedSite={site}
          onClose={() => setEditor(null)}
          onSaved={async () => {
            if (editor.queued)
              storeQueue(queue.filter((q) => q.key !== editor.queued!.key));
            await refresh();
            notify("Record saved to your workspace.");
          }}
          onQueue={async (draft) => {
            await storeQueue([
              ...queue.filter((q) => q.key !== draft.key),
              draft,
            ]);
            notify("Draft saved on this device. It has not been submitted.");
          }}
        />
      )}
      {detail && !editor && (
        <RecordDetail
          record={detail}
          onLinked={(data) => {
            setEditor({
              module: detail.module,
              queued: {
                key: crypto.randomUUID(),
                module: detail.module,
                siteId: detail.siteId,
                data,
                createdAt: new Date().toISOString(),
              },
            });
            setDetail(null);
          }}
          snapshot={snapshot}
          onClose={() => setDetail(null)}
          onEdit={() => {
            setEditor({ module: detail.module, existing: detail });
            setDetail(null);
          }}
          onChanged={refresh}
        />
      )}
      {showQueue && (
        <Modal
          title="Offline drafts"
          description="Drafts stay on this device until synced. Sync creates drafts for review; it never approves records."
          onClose={() => setShowQueue(false)}
        >
          <div className="modal-body">
            <div className="offline-enable">
              <p>
                Enable offline startup and attachment storage on this trusted
                device.
              </p>
              <button
                className="button secondary"
                onClick={async () => {
                  try {
                    await cacheOfflineContext(snapshot);
                    notify("Offline field capture enabled on this device.");
                  } catch (error) {
                    notify((error as Error).message);
                  }
                }}
              >
                Enable this device
              </button>
              <Link href="/offline" className="button secondary">
                Open field capture
              </Link>
            </div>
            {queue.length ? (
              queue.map((q) => (
                <div className="queued-draft" key={q.key}>
                  <ClipboardList size={19} />
                  <div>
                    <strong>{modules[q.module].singular}</strong>
                    <small>{String(q.data.date || q.createdAt)}</small>
                    {q.error && <p className="form-error">{q.error}</p>}
                  </div>
                  <button
                    className="icon-button"
                    aria-label="Edit offline draft"
                    onClick={async () => {
                      if (q.recordId) {
                        try {
                          const latest = await api(
                            `/api/records/${q.recordId}`,
                          );
                          if (!["Draft", "Rejected"].includes(latest.status)) {
                            notify(
                              "The server record is locked. Keep this draft for reference or discard it.",
                            );
                            return;
                          }
                          setShowQueue(false);
                          setConflict({ draft: q, latest });
                        } catch (e) {
                          notify((e as Error).message);
                        }
                        return;
                      }
                      if (q.syncedRecordId) {
                        notify(
                          "This record is saved. Sync again to finish its attachment uploads.",
                        );
                        return;
                      }
                      setShowQueue(false);
                      setEditor({ module: q.module, queued: q });
                    }}
                  >
                    <PencilQueue />
                  </button>
                  <button
                    className="icon-button"
                    aria-label="Discard draft"
                    onClick={async () => {
                      await removeOfflineFiles(
                        (q.attachments || []).map((f) => f.id),
                      );
                      await storeQueue(queue.filter((d) => d.key !== q.key));
                    }}
                  >
                    <X size={16} />
                  </button>
                </div>
              ))
            ) : (
              <Empty
                title="Everything is in sync"
                description="Create daily report, stock, or attendance drafts while offline."
              />
            )}
            <p className="info-note">
              Use offline drafts only on a trusted device. Sign-out preserves
              pending drafts for your next session.
            </p>
          </div>
          <div className="modal-footer">
            <span>{online ? "Connection available" : "No connection"}</span>
            <button
              className="button primary"
              onClick={sync}
              disabled={!online || syncing || !queue.length}
            >
              {syncing ? (
                <LoaderCircle className="spin" size={15} />
              ) : (
                <RefreshCw size={15} />
              )}
              Sync drafts
            </button>
          </div>
        </Modal>
      )}
      {conflict && (
        <OfflineConflict
          draft={conflict.draft}
          latest={conflict.latest}
          onClose={() => setConflict(null)}
          onMerge={(data) => {
            setEditor({
              module: conflict.draft.module,
              existing: conflict.latest,
              queued: {
                ...conflict.draft,
                data,
                version: conflict.latest.version,
                error: undefined,
              },
            });
            setConflict(null);
          }}
        />
      )}
    </div>
  );
}
function PencilQueue() {
  return <RefreshCw size={14} />;
}
function Activity({
  records,
  onOpen,
}: {
  records: ERPRecord[];
  onOpen: (r: ERPRecord) => void;
}) {
  return records.length ? (
    <div className="activity-list">
      {records.map((r) => (
        <button className="activity-row" key={r.id} onClick={() => onOpen(r)}>
          <span className="activity-icon">
            {r.module === "expenses" ? (
              <ReceiptText size={17} />
            ) : r.module === "attendance" ? (
              <HardHat size={17} />
            ) : (
              <ClipboardList size={17} />
            )}
          </span>
          <div>
            <strong>
              {String(r.data.name || r.data.description || r.reference)}
            </strong>
            <small>
              {modules[r.module].title} · {r.reference} ·{" "}
              {displayDate(r.data.date || r.createdAt)}
            </small>
          </div>
          <Badge status={r.status} />
          <ArrowUpRight size={15} />
        </button>
      ))}
    </div>
  ) : (
    <Empty
      title="No activity in this period"
      description="Change the filters to see other project records."
    />
  );
}
function Reports({
  snapshot,
  site,
  start,
  end,
}: {
  snapshot: Snapshot;
  site: string;
  start: string;
  end: string;
}) {
  return (
    <>
      <ReportCenter snapshot={snapshot} site={site} start={start} end={end} />
      <details className="simple-details report-download-options">
        <summary>
          Quick downloads and data tools <span>Optional</span>
        </summary>
        <div className="reports-grid">
          {moduleKeys
            .filter((m) => can(snapshot.user, m, "export"))
            .map((m) => (
              <section className="panel report-card" key={m}>
                <span className="report-icon">
                  <FileBarChart2 size={24} strokeWidth={1.4} />
                </span>
                <h2>{modules[m].title}</h2>
                <p>{modules[m].description}</p>
                <small>
                  {displayDate(start)} – {displayDate(end)} ·{" "}
                  {site === "all" ? "All authorized sites" : "Selected site"}
                </small>
                <div className="report-downloads">
                  <a
                    href={`/api/export?module=${m}&site=${site}&from=${start}&to=${end}&format=csv`}
                  >
                    CSV <Download size={13} />
                  </a>
                  <a
                    href={`/api/export?module=${m}&site=${site}&from=${start}&to=${end}&format=xlsx`}
                  >
                    Excel <Download size={13} />
                  </a>
                  <a
                    href={`/api/export?module=${m}&site=${site}&from=${start}&to=${end}&format=pdf`}
                    target="_blank"
                  >
                    PDF <Download size={13} />
                  </a>
                </div>
              </section>
            ))}
        </div>
        {snapshot.user.role === "Admin" && (
          <div className="portability panel">
            <div>
              <h3>Company data export</h3>
              <p>
                Download project settings, operational records, members, and
                audit history as JSON. Store exports securely.
              </p>
            </div>
            <a
              download
              href="/api/export?module=all&format=json"
              className="button secondary"
            >
              <Download size={15} />
              Export workspace
            </a>
          </div>
        )}
      </details>
    </>
  );
}
