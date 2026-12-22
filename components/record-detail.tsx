"use client";
import { useState, useEffect } from "react";
import Image from "next/image";
import {
  Check,
  Send,
  Undo2,
  CreditCard,
  Pencil,
  Printer,
  Download,
  Paperclip,
  LoaderCircle,
  QrCode,
  Trash2,
  LockKeyhole,
} from "lucide-react";
import {
  modules,
  money,
  number,
  can,
  type ERPRecord,
  type Snapshot,
  type Data,
} from "@/lib/config";
import { quantity, balance, displayDate } from "@/lib/metrics";
import {
  canReviewNow,
  approvalSummary,
  type ApprovalPlan,
} from "@/lib/approval-shared";
import { Modal, Badge, api } from "./ui";
import { primaryFieldKeys } from "@/lib/form-layout";
export function RecordDetail({
  record: r,
  snapshot,
  onClose,
  onEdit,
  onChanged,
  onLinked,
}: {
  record: ERPRecord;
  snapshot: Snapshot;
  onClose: () => void;
  onEdit: () => void;
  onChanged: () => Promise<void>;
  onLinked: (data: Data) => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [action, setAction] = useState(""),
    [reason, setReason] = useState("");
  const [files, setFiles] = useState<{ id: string; name: string }[]>([]);
  const config = modules[r.module],
    locked =
      !["sites", "inventory", "equipment", "vendors"].includes(r.module) &&
      ["Approved", "Paid", "Reversed", "Archived"].includes(r.status);
  useEffect(() => {
    let cancelled = false;
    api(`/api/files?recordId=${r.id}`)
      .then((result) => {
        if (!cancelled) setFiles(result);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [r.id]);
  async function act(name: string, why = reason) {
    setBusy(true);
    setError("");
    try {
      await api(
        `/api/records/${r.id}`,
        { action: name, version: r.version, reason: why },
        "PATCH",
      );
      await onChanged();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const title = String(
    r.data.name || r.data.description || r.data.custodian || r.reference,
  );
  const find = (id: unknown) => snapshot.records.find((v) => v.id === id);
  function value(key: string, v: unknown) {
    if (!v && v !== 0) return "—";
    if (["rate", "amount", "cost", "dailyRate", "total"].includes(key))
      return money(v);
    if (key.toLowerCase().includes("date")) return displayDate(v);
    if (key.endsWith("Id")) {
      const found = find(v);
      return String(found?.data.name || found?.reference || v);
    }
    return String(v);
  }
  return (
    <Modal
      wide
      title={title}
      description={`${r.reference} · ${config.title} · Version ${r.version}`}
      onClose={onClose}
    >
      <div className="modal-body">
        <div className="detail-status">
          <Badge status={r.status} />
          <span>{String(find(r.siteId)?.data.name || "Project-wide")}</span>
          {locked && (
            <span className="locked-label">
              <LockKeyhole size={12} />
              Approved record locked
            </span>
          )}
        </div>
        {r.comment && <div className="info-note">{r.comment}</div>}
        {r.status === "Submitted" && (
          <p className="info-note">
            <Check size={15} />
            {approvalSummary(r.data)}
          </p>
        )}
        {r.data.approvalPlan !== undefined && (
          <div className="approval-history">
            {(r.data.approvalPlan as unknown as ApprovalPlan).steps.map(
              (step) => (
                <div key={step.id}>
                  <strong>
                    {step.name} ·{" "}
                    {step.mode === "all" ? "All reviewers" : "Any reviewer"}
                  </strong>
                  <small>
                    {step.reviewers
                      .map(
                        (id) =>
                          snapshot.members?.find((u) => u.id === id)?.name ||
                          "Former member",
                      )
                      .join(", ")}
                  </small>
                  {(r.data.approvalPlan as unknown as ApprovalPlan).decisions
                    .filter((d) => d.stepId === step.id)
                    .map((d) => (
                      <small key={d.userId}>
                        {snapshot.members?.find((u) => u.id === d.userId)
                          ?.name || "Former member"}{" "}
                        · {displayDate(d.at)}
                        {d.comment ? ` · ${d.comment}` : ""}
                      </small>
                    ))}
                </div>
              ),
            )}
          </div>
        )}
        {r.module === "staff" &&
          r.data.photoId !== undefined &&
          r.data.photoId !== "" && (
            <a href={`/api/files?id=${r.data.photoId}`}>
              <Image
                unoptimized
                className="staff-portrait"
                src={`/api/files?id=${r.data.photoId}&inline=true`}
                width={90}
                height={110}
                alt="Staff portrait"
              />
            </a>
          )}
        {Array.isArray(r.data.validationWarnings) &&
          (r.data.validationWarnings as string[]).length > 0 && (
            <div className="info-note">
              <ul>
                {(r.data.validationWarnings as string[]).map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}
        <dl className="detail-grid">
          {config.fields
            .filter(
              (f) =>
                primaryFieldKeys(r.module, r.data).has(f.key) &&
                r.data[f.key] !== undefined &&
                r.data[f.key] !== "",
            )
            .map((f) => (
              <div
                key={f.key}
                className={f.type === "textarea" ? "span-two" : ""}
              >
                <dt>{f.label}</dt>
                <dd>{value(f.key, r.data[f.key])}</dd>
              </div>
            ))}
        </dl>
        {config.fields.some(
          (f) =>
            !primaryFieldKeys(r.module, r.data).has(f.key) &&
            r.data[f.key] !== undefined &&
            r.data[f.key] !== "",
        ) && (
          <details className="simple-details">
            <summary>
              More details <span>Saved settings and references</span>
            </summary>
            <dl className="detail-grid">
              {config.fields
                .filter(
                  (f) =>
                    !primaryFieldKeys(r.module, r.data).has(f.key) &&
                    r.data[f.key] !== undefined &&
                    r.data[f.key] !== "",
                )
                .map((f) => (
                  <div
                    key={f.key}
                    className={f.type === "textarea" ? "span-two" : ""}
                  >
                    <dt>{f.label}</dt>
                    <dd>{value(f.key, r.data[f.key])}</dd>
                  </div>
                ))}
            </dl>
          </details>
        )}
        {r.module === "boq" && (
          <div className="detail-metrics">
            <div>
              <span>Approved actual</span>
              <strong>
                {number(quantity(r.id, snapshot.records))} {String(r.data.unit)}
              </strong>
            </div>
            <div>
              <span>Remaining</span>
              <strong>
                {number(
                  Math.max(
                    0,
                    Number(r.data.target) - quantity(r.id, snapshot.records),
                  ),
                )}
              </strong>
            </div>
            <div>
              <span>Completion</span>
              <strong>
                {number(
                  (quantity(r.id, snapshot.records) / Number(r.data.target)) *
                    100,
                )}
                %
              </strong>
            </div>
          </div>
        )}
        {r.module === "inventory" && (
          <>
            <h3 className="section-label">
              On-hand by site · approved movements
            </h3>
            <div className="detail-metrics">
              {snapshot.records
                .filter((s) => s.module === "sites")
                .map((s) => (
                  <div key={s.id}>
                    <span>{String(s.data.name)}</span>
                    <strong>
                      {number(balance(r.id, s.id, snapshot.records))}{" "}
                      {String(r.data.unit)}
                    </strong>
                  </div>
                ))}
            </div>
          </>
        )}
        {r.module === "advances" && (
          <div className="detail-metrics">
            <div>
              <span>Retired</span>
              <strong>
                {money(
                  snapshot.records
                    .filter(
                      (e) =>
                        e.module === "expenses" &&
                        ["Approved", "Paid"].includes(e.status) &&
                        e.data.advanceId === r.id,
                    )
                    .reduce((n, e) => n + Number(e.data.amount), 0),
                )}
              </strong>
            </div>
            <div>
              <span>Outstanding</span>
              <strong>
                {money(
                  Number(r.data.amount) -
                    snapshot.records
                      .filter(
                        (e) =>
                          e.module === "expenses" &&
                          ["Approved", "Paid"].includes(e.status) &&
                          e.data.advanceId === r.id,
                      )
                      .reduce((n, e) => n + Number(e.data.amount), 0),
                )}
              </strong>
            </div>
          </div>
        )}
        {Array.isArray(r.data.lines) && (
          <div className="table-scroll detail-table">
            <table>
              <thead>
                <tr>
                  {r.module === "payroll" ? (
                    <>
                      <th>Employee</th>
                      <th>Days</th>
                      <th>Base</th>
                      <th>Overtime</th>
                      <th>Allowances</th>
                      <th>Deductions</th>
                      <th>Net</th>
                      <th>Payslip</th>
                    </>
                  ) : (
                    <>
                      <th>Work item</th>
                      <th>Section</th>
                      <th>Quantity</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {(r.data.lines as Data[]).map((l, i) => (
                  <tr key={i}>
                    {r.module === "payroll" ? (
                      <>
                        <td>
                          {String(l.name)}
                          <small>{String(l.staffNumber)}</small>
                        </td>
                        <td>{number(l.days)}</td>
                        <td>{money(l.base)}</td>
                        <td>{money(l.overtime)}</td>
                        <td>{money(l.allowances)}</td>
                        <td>{money(l.deductions)}</td>
                        <td className="strong">{money(l.net)}</td>
                        <td>
                          <a
                            className="text-link"
                            target="_blank"
                            href={`/api/export?module=payroll&format=pdf&id=${r.id}&employee=${l.staffId}`}
                          >
                            PDF payslip <Printer size={13} />
                          </a>
                        </td>
                      </>
                    ) : (
                      <>
                        <td>
                          {String(
                            find(l.workItemId)?.data.name || l.workItemId,
                          )}
                        </td>
                        <td>{String(l.section)}</td>
                        <td>{number(l.quantity)}</td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            {r.module === "payroll" && (
              <p className="info-note">
                Effective rate × approved days / hours / task units + overtime ×
                multiplier + allowances − deductions. Approved payroll is
                locked.
              </p>
            )}
          </div>
        )}
        {r.data.paymentReference ? (
          <p className="info-note">
            <CreditCard size={15} />
            Payment reference: {String(r.data.paymentReference)} ·{" "}
            {displayDate(r.data.paidAt)}
          </p>
        ) : null}
        {files.length > 0 && (
          <div className="attachments">
            <h3 className="section-label">Supporting documents</h3>
            {files.map((f) => (
              <a
                className="attachment"
                href={`/api/files?id=${f.id}`}
                key={f.id}
              >
                <Paperclip size={15} />
                {f.name}
                <Download size={14} />
              </a>
            ))}
          </div>
        )}
        <div className="detail-meta">
          Created {displayDate(r.createdAt)} · Updated{" "}
          {displayDate(r.updatedAt)}
        </div>
        {action && (
          <div className="reason-form">
            <label>
              {action === "pay"
                ? "Payment reference"
                : "Reason for this action"}
              <textarea
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={
                  action === "pay"
                    ? "Bank transfer or cash payment reference"
                    : "A clear reason will be retained in the audit log"
                }
                autoFocus
              />
            </label>
            <div className="inline-actions">
              <button
                className="button secondary"
                onClick={() => setAction("")}
              >
                Cancel
              </button>
              <button
                className="button primary"
                disabled={busy || reason.length < 4}
                onClick={() => act(action)}
              >
                Confirm {action}
              </button>
            </div>
          </div>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </div>
      <div className="modal-footer detail-actions">
        {busy && <LoaderCircle className="spin" size={15} />}
        {can(snapshot.user, r.module, "edit") &&
          r.status !== "Submitted" &&
          (!locked ||
            (["boq", "budgets", "staff"].includes(r.module) &&
              r.status === "Approved")) && (
            <button className="button secondary" onClick={onEdit}>
              <Pencil size={14} />
              {locked ? "Revise baseline" : "Edit"}
            </button>
          )}
        {can(snapshot.user, r.module, "delete") && !locked && (
          <button className="button subtle" onClick={() => setAction("delete")}>
            <Trash2 size={14} />
            Delete
          </button>
        )}
        {can(snapshot.user, r.module, "export") && (
          <a
            className="button secondary"
            href={`/api/export?module=${r.module}&id=${r.id}&format=pdf`}
            target="_blank"
          >
            <Printer size={14} />
            {r.module === "staff" ? "Print QR ID" : "Print / PDF"}
          </a>
        )}
        {r.status === "Reversed" && can(snapshot.user, r.module, "create") && (
          <button
            className="button secondary"
            onClick={() => onLinked({ ...r.data, replacesId: r.id })}
          >
            Create corrected record
          </button>
        )}
        {r.module === "documents" &&
          r.status === "Approved" &&
          can(snapshot.user, "documents", "create") && (
            <button
              className="button secondary"
              onClick={() =>
                onLinked({
                  ...r.data,
                  supersedesId: r.id,
                  revision: "",
                  replacesId: "",
                })
              }
            >
              Create document revision
            </button>
          )}
        {r.module === "staff" && can(snapshot.user, "staff", "export") && (
          <a
            className="button secondary"
            href={`/api/export?module=staff&id=${r.id}&format=pdf&layout=tag`}
          >
            Download QR tag
          </a>
        )}
        {r.module === "staff" && can(snapshot.user, "staff", "edit") && (
          <button
            className="button secondary"
            onClick={() => setAction("reissue")}
          >
            <QrCode size={14} />
            Reissue ID
          </button>
        )}
        {r.module === "staff" &&
          can(snapshot.user, "staff", "edit") &&
          r.data.qrActive !== false && (
            <button
              className="button secondary"
              onClick={() => setAction("disableId")}
            >
              Disable ID
            </button>
          )}
        {r.status === "Submitted" && snapshot.user.role === "Admin" && (
          <button
            className="button secondary"
            onClick={() => setAction("reroute")}
          >
            Restart approval route
          </button>
        )}
        {can(snapshot.user, r.module, "submit") &&
          ["Draft", "Rejected"].includes(r.status) && (
            <button
              className="button primary"
              disabled={busy}
              onClick={() => act("submit")}
            >
              <Send size={14} />
              Submit for review
            </button>
          )}
        {canReviewNow(snapshot.user, r) && (
          <>
            <button
              className="button secondary"
              disabled={busy}
              onClick={() => setAction("reject")}
            >
              <Undo2 size={14} />
              Return
            </button>
            <button
              className="button primary"
              disabled={busy}
              onClick={() => act("approve")}
            >
              <Check size={14} />
              Approve
            </button>
          </>
        )}
        {can(snapshot.user, r.module, "pay") &&
          r.status === "Approved" &&
          ["expenses", "advances", "payroll"].includes(r.module) &&
          !r.data.advanceId && (
            <button className="button primary" onClick={() => setAction("pay")}>
              <CreditCard size={14} />
              Mark paid
            </button>
          )}
        {can(snapshot.user, r.module, "approve") &&
          ["Approved", "Paid"].includes(r.status) &&
          config.approval && (
            <button
              className="button subtle danger"
              onClick={() => setAction("reverse")}
            >
              Reverse
            </button>
          )}
      </div>
    </Modal>
  );
}
