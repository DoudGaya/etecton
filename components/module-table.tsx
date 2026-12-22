"use client";
import { useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { expenseCategory } from "@/lib/expense-entry";
import {
  ArrowDownUp,
  ArrowUpRight,
  Download,
  Search,
  Upload,
  Printer,
  Plus,
  ChevronLeft,
  ChevronRight,
  Package,
  Check,
  FileSpreadsheet,
  LoaderCircle,
} from "lucide-react";
import {
  type Snapshot,
  type ERPRecord,
  type ModuleKey,
  modules,
  money,
  number,
  can,
  approved,
} from "@/lib/config";
import { balance, quantity, displayDate } from "@/lib/metrics";
import { Badge, Avatar, Empty, Modal, api } from "./ui";
export function ModuleTable({
  module,
  snapshot,
  records,
  onOpen,
  onCreate,
  onChanged,
  site,
  start,
  end,
}: {
  module: ModuleKey;
  snapshot: Snapshot;
  records: ERPRecord[];
  onOpen: (r: ERPRecord) => void;
  onCreate: () => void;
  onChanged: () => Promise<void>;
  site: string;
  start: string;
  end: string;
}) {
  const params = useSearchParams();
  const [tab, setTab] = useState("All records"),
    [search, setSearch] = useState(params.get("category") || ""),
    [page, setPage] = useState(0),
    [ascending, setAscending] = useState(false),
    [importing, setImporting] = useState(false);
  const config = modules[module];
  const rows = records.filter(
    (r) => r.module === module && r.status !== "Archived",
  );
  const localFiltered = rows
    .filter(
      (r) =>
        (tab === "All records" || r.status === tab) &&
        `${r.reference} ${JSON.stringify(r.data)} ${module === "expenses" ? expenseCategory(r.data.category) : ""}`
          .toLowerCase()
          .includes(search.toLowerCase()),
    )
    .sort((a, b) =>
      ascending
        ? a.reference.localeCompare(b.reference)
        : b.createdAt.localeCompare(a.createdAt),
    );
  const query = new URLSearchParams({
    module,
    site,
    from: start,
    to: end,
    status: tab,
    search,
    page: String(page),
    limit: "12",
    ascending: String(ascending),
  }).toString();
  const [serverData, setServerData] = useState<{
      key: string;
      records: ERPRecord[];
      total: number;
    } | null>(null),
    [listError, setListError] = useState("");
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      api(`/api/records/list?${query}`)
        .then((result) => {
          if (active) {
            if (result.total > 0 && page * 12 >= result.total) {
              setPage(0);
              return;
            }
            setServerData({ ...result, key: query });
            setListError("");
          }
        })
        .catch((error) => {
          if (active) setListError(error.message);
        });
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, page, snapshot.records]);
  const total =
    serverData?.key === query ? serverData.total : localFiltered.length;
  const pageCount = Math.max(1, Math.ceil(total / 12));
  const current = Math.min(page, pageCount - 1);
  const filtered =
    serverData?.key === query
      ? serverData.records
      : localFiltered.slice(current * 12, current * 12 + 12);
  const sum = rows
    .filter(approved)
    .reduce((n, r) => n + Number(r.data.amount || r.data.total || 0), 0);
  const exportUrl = `/api/export?module=${module}&site=${site}&from=${start}&to=${end}`;
  function format(r: ERPRecord, key: string, kind?: string) {
    const v = key === "siteId" ? r.siteId : r.data[key];
    if (kind === "money") return money(v);
    if (kind === "date") return displayDate(v);
    if (kind === "number") return number(v);
    if (["staff", "boq", "item", "site"].includes(kind || "")) {
      const found = snapshot.records.find((x) => x.id === v);
      return String(found?.data.name || "—");
    }
    return String(v || "—");
  }
  return (
    <>
      {listError && (
        <p className="form-error" role="alert">
          {listError}
        </p>
      )}
      {["expenses", "advances", "payroll", "procurement"].includes(module) && (
        <div className="summary-strip">
          <div>
            <span>Approved total</span>
            <strong>{money(sum)}</strong>
          </div>
          <div>
            <span>Paid</span>
            <strong>
              {money(
                rows
                  .filter((r) => r.status === "Paid")
                  .reduce(
                    (n, r) => n + Number(r.data.amount || r.data.total || 0),
                    0,
                  ),
              )}
            </strong>
          </div>
          <div>
            <span>Awaiting approval</span>
            <strong>
              {number(rows.filter((r) => r.status === "Submitted").length)}{" "}
              <small>records</small>
            </strong>
          </div>
          <div>
            <span>Drafts & returned</span>
            <strong>
              {number(
                rows.filter((r) => ["Draft", "Rejected"].includes(r.status))
                  .length,
              )}{" "}
              <small>records</small>
            </strong>
          </div>
        </div>
      )}
      <section className="panel module-panel">
        <div className="module-toolbar">
          <div className="record-tabs">
            {[
              "All records",
              ...(config.approval
                ? [
                    "Draft",
                    "Submitted",
                    "Approved",
                    ...(["expenses", "advances", "payroll"].includes(module)
                      ? ["Paid"]
                      : []),
                  ]
                : []),
            ].map((t) => (
              <button
                className={tab === t ? "selected" : ""}
                key={t}
                onClick={() => {
                  setTab(t);
                  setPage(0);
                }}
              >
                {t === "Submitted" ? "Pending approval" : t}
                {t === "All records" && <span>{rows.length}</span>}
              </button>
            ))}
          </div>
          <div className="module-tools">
            <div className="input-search">
              <Search size={15} />
              <input
                aria-label="Search records"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(0);
                }}
                placeholder={`Search ${config.title.toLowerCase()}…`}
              />
            </div>
            <button
              className="icon-button bordered"
              title="Reverse sort order"
              aria-label="Reverse sort order"
              onClick={() => setAscending(!ascending)}
            >
              <ArrowDownUp size={15} />
            </button>
            {module === "boq" && can(snapshot.user, module, "create") && (
              <button
                className="button secondary"
                onClick={() => setImporting(true)}
              >
                <Upload size={14} />
                Import BOQ
              </button>
            )}
            {can(snapshot.user, module, "export") && (
              <details className="dropdown">
                <summary className="button secondary">
                  <Download size={14} />
                  Export
                </summary>
                <div className="dropdown-menu">
                  <a href={exportUrl + "&format=csv"}>CSV spreadsheet</a>
                  <a href={exportUrl + "&format=xlsx"}>Excel workbook</a>
                  <a href={exportUrl + "&format=pdf"}>Download PDF</a>
                  <a
                    href={`/print/${module}?site=${site}&from=${start}&to=${end}`}
                    target="_blank"
                  >
                    Print / save PDF
                  </a>
                </div>
              </details>
            )}
          </div>
        </div>
        {filtered.length ? (
          <>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th className="ref-column">Reference</th>
                    {config.columns.map((c) => (
                      <th
                        key={c.key}
                        className={c.format === "money" ? "align-right" : ""}
                      >
                        {c.label}
                      </th>
                    ))}
                    {module === "inventory" && <th>On hand</th>}
                    {module === "budgets" && (
                      <>
                        <th>Approved actual</th>
                        <th>Remaining</th>
                      </>
                    )}
                    {module === "boq" && <th>Progress</th>}
                    {module === "advances" && <th>Outstanding</th>}
                    <th>Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((r) => (
                    <tr
                      key={r.id}
                      tabIndex={0}
                      onClick={() => onOpen(r)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") onOpen(r);
                      }}
                    >
                      <td className="mono ref-cell">{r.reference}</td>
                      {config.columns.map((c, i) => (
                        <td
                          key={c.key}
                          className={`${c.format === "money" ? "align-right strong" : ""} ${i === 0 ? "primary-cell" : ""}`}
                        >
                          {module === "staff" && c.key === "name" ? (
                            <div className="cell-person">
                              <Avatar name={String(r.data.name)} />
                              <strong>{String(r.data.name)}</strong>
                            </div>
                          ) : (
                            format(r, c.key, c.format)
                          )}
                        </td>
                      ))}
                      {module === "inventory" && (
                        <td>
                          <span className="stock-balance">
                            {number(
                              snapshot.records
                                .filter(
                                  (s) =>
                                    s.module === "sites" &&
                                    (site === "all" || s.id === site),
                                )
                                .reduce(
                                  (n, s) =>
                                    n + balance(r.id, s.id, snapshot.records),
                                  0,
                                ),
                            )}{" "}
                            {String(r.data.unit)}
                          </span>
                        </td>
                      )}
                      {module === "budgets" &&
                        (() => {
                          const actual = snapshot.records
                            .filter(
                              (e) =>
                                e.module === "expenses" &&
                                approved(e) &&
                                e.siteId === r.siteId &&
                                e.data.costCodeId === r.id,
                            )
                            .reduce((n, e) => n + Number(e.data.amount), 0);
                          return (
                            <>
                              <td>{money(actual)}</td>
                              <td
                                className={
                                  actual > Number(r.data.amount)
                                    ? "overrun"
                                    : ""
                                }
                              >
                                {money(Number(r.data.amount) - actual)}
                              </td>
                            </>
                          );
                        })()}
                      {module === "boq" && (
                        <td>
                          <div className="table-progress">
                            <span>
                              {number(
                                (quantity(r.id, snapshot.records) /
                                  Number(r.data.target)) *
                                  100,
                              )}
                              %
                            </span>
                            <div className="progress-track">
                              <i
                                style={{
                                  width: `${Math.min(100, (quantity(r.id, snapshot.records) / Number(r.data.target)) * 100)}%`,
                                }}
                              />
                            </div>
                          </div>
                        </td>
                      )}
                      {module === "advances" && (
                        <td>
                          {money(
                            Number(r.data.amount) -
                              snapshot.records
                                .filter(
                                  (e) =>
                                    e.module === "expenses" &&
                                    approved(e) &&
                                    e.data.advanceId === r.id,
                                )
                                .reduce((n, e) => n + Number(e.data.amount), 0),
                          )}
                        </td>
                      )}
                      <td>
                        <Badge status={r.status} />
                      </td>
                      <td>
                        <ArrowUpRight size={14} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="table-footer">
              <span>
                Showing {current * 12 + 1}–{Math.min((current + 1) * 12, total)}{" "}
                of {total} records
              </span>
              <div>
                <button
                  className="icon-button bordered"
                  aria-label="Previous page"
                  disabled={current === 0}
                  onClick={() => setPage(current - 1)}
                >
                  <ChevronLeft size={15} />
                </button>
                <span>
                  {current + 1} / {pageCount}
                </span>
                <button
                  className="icon-button bordered"
                  aria-label="Next page"
                  disabled={current + 1 >= pageCount}
                  onClick={() => setPage(current + 1)}
                >
                  <ChevronRight size={15} />
                </button>
              </div>
            </div>
          </>
        ) : (
          <Empty
            title={
              rows.length
                ? "No matching records"
                : `Your ${config.title.toLowerCase()} start here`
            }
            description={
              rows.length
                ? "Try another search or status filter."
                : config.description
            }
            action={
              can(snapshot.user, module, "create") && (
                <button className="button primary" onClick={onCreate}>
                  <Plus size={15} />
                  Add {config.singular}
                </button>
              )
            }
          />
        )}
      </section>
      {module === "staff" && can(snapshot.user, "staff", "export") && (
        <a
          className="button secondary bottom-action"
          href={`/print/staff?site=${site}`}
          target="_blank"
        >
          <Printer size={15} />
          Print all staff ID cards
        </a>
      )}
      {module === "inventory" && (
        <div className="info-note">
          <Package size={16} />
          Balances derive from approved stock movements. Open a material to see
          on-hand stock by site. Standard-cost valuation is on-hand quantity ×
          catalog cost.
        </div>
      )}
      {importing && (
        <ImportBOQ
          snapshot={snapshot}
          selectedSite={site}
          onClose={() => setImporting(false)}
          onChanged={onChanged}
        />
      )}
    </>
  );
}
function ImportBOQ({
  snapshot,
  selectedSite,
  onClose,
  onChanged,
}: {
  snapshot: Snapshot;
  selectedSite: string;
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const [importId, setImportId] = useState("");
  const [site, setSite] = useState(selectedSite === "all" ? "" : selectedSite),
    [rows, setRows] = useState<Record<string, unknown>[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function preview(file: File) {
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/import", { method: "POST", body: form });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error);
      setRows(result.rows);
      setImportId(result.importId);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    setBusy(true);
    try {
      await api("/api/import", { rows, siteId: site, importId });
      await onChanged();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      wide
      title="Import BOQ"
      description="Review spreadsheet rows before importing them as unapproved drafts."
      onClose={onClose}
    >
      <div className="modal-body">
        <p className="info-note">
          <FileSpreadsheet size={17} />
          Use these column headings: code, name, package, unit, target, rate,
          startDate, endDate, reason. Dates use YYYY-MM-DD. Maximum 300 rows.
        </p>
        <label>
          Assign to site
          <select value={site} onChange={(e) => setSite(e.target.value)}>
            <option value="">Select a site</option>
            {snapshot.records
              .filter((r) => r.module === "sites")
              .map((r) => (
                <option key={r.id} value={r.id}>
                  {String(r.data.name)}
                </option>
              ))}
          </select>
        </label>
        <label>
          CSV or Excel spreadsheet
          <input
            type="file"
            accept=".csv,.xlsx"
            onChange={(e) => {
              if (e.target.files?.[0]) preview(e.target.files[0]);
            }}
          />
        </label>
        {rows.length > 0 && (
          <>
            <h3 className="section-label">
              {rows.length} rows ready for review
            </h3>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Work item</th>
                    <th>Unit</th>
                    <th>Target</th>
                    <th>Rate</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, 12).map((r, i) => (
                    <tr key={i}>
                      <td>{String(r.code || "")}</td>
                      <td>{String(r.name || "")}</td>
                      <td>{String(r.unit || "")}</td>
                      <td>{String(r.target || "")}</td>
                      <td>{money(r.rate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </div>
      <div className="modal-footer">
        <button className="button secondary" onClick={onClose}>
          Cancel
        </button>
        <button
          className="button primary"
          disabled={busy || !site || !rows.length}
          onClick={save}
        >
          {busy ? (
            <LoaderCircle className="spin" size={15} />
          ) : (
            <Check size={15} />
          )}
          Import {rows.length || ""} drafts
        </button>
      </div>
    </Modal>
  );
}
