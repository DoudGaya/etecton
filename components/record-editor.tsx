"use client";
import { useState, useEffect } from "react";
import { Plus, Trash2, LoaderCircle, Paperclip, Info } from "lucide-react";
import {
  modules,
  approved,
  type Data,
  type ERPRecord,
  type ModuleKey,
  type Snapshot,
  salaryAccess,
  can,
} from "@/lib/config";
import { storeOfflineFile } from "@/lib/offline";
import { Modal, api } from "./ui";
import { ExpenseEditor } from "./expense-editor";
import { RecordFields } from "./record-fields";
import { FORM_HELP, primaryFieldKeys, relevantField } from "@/lib/form-layout";
import { formDefaults } from "@/lib/simple-input";
export interface QueuedDraft {
  key: string;
  module: ModuleKey;
  siteId: string | null;
  data: Data;
  createdAt: string;
  error?: string;
  recordId?: string;
  version?: number;
  syncedRecordId?: string;
  attachments?: { id: string; name: string; type: string; size: number }[];
}
export interface RecordEditorProps {
  module: ModuleKey;
  snapshot: Snapshot;
  existing?: ERPRecord;
  initialDraft?: QueuedDraft;
  selectedSite: string;
  forceOffline?: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onQueue: (draft: QueuedDraft) => void | Promise<void>;
}

export function RecordEditor(props: RecordEditorProps) {
  return props.module === "expenses" ? (
    <ExpenseEditor {...props} />
  ) : (
    <GeneralRecordEditor {...props} />
  );
}

function GeneralRecordEditor({
  module,
  snapshot,
  existing,
  initialDraft,
  selectedSite,
  forceOffline = false,
  onClose,
  onSaved,
  onQueue,
}: RecordEditorProps) {
  const config = modules[module];
  const [customCategories, setCustomCategories] = useState<string[]>([]);
  useEffect(() => {
    if (["expenses", "budgets", "procurement", "requests"].includes(module))
      api("/api/operations")
        .then((result) =>
          setCustomCategories(result.config.customCategories || []),
        )
        .catch(() => {});
  }, [module]);
  const sites = snapshot.records.filter((r) => r.module === "sites");
  const [site, setSite] = useState(
    existing?.siteId ||
      initialDraft?.siteId ||
      (selectedSite !== "all" ? selectedSite : sites[0]?.id) ||
      "",
  );
  const [lines, setLines] = useState<Data[]>(
    (initialDraft?.data.lines as Data[]) ||
      (existing?.data.lines as Data[]) || [
        { workItemId: "", quantity: "", section: "" },
      ],
  );
  const [adjustments, setAdjustments] = useState<Data[]>(
    (existing?.data.adjustments as Data[]) || [],
  );
  const [conversions, setConversions] = useState<Data[]>(
    (existing?.data.conversions as Data[]) || [],
  );
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [savedRecord, setSavedRecord] = useState<ERPRecord | null>(null);
  const [values, setValues] = useState<Data>(() =>
    formDefaults(module, snapshot.workspace, existing, initialDraft?.data),
  );
  const [createKey] = useState(() => initialDraft?.key || crypto.randomUUID());
  const primary = primaryFieldKeys(module, values, existing);
  const visibleFields = config.fields.filter(
    (f) =>
      relevantField(module, f.key, values) &&
      (module !== "staff" ||
        salaryAccess(snapshot.user) ||
        !["rate", "payBasis", "rateEffective", "emergencyContact"].includes(
          f.key,
        )),
  );
  const coreFields = visibleFields.filter((f) => primary.has(f.key));
  const extraFields = visibleFields.filter((f) => !primary.has(f.key));
  const changeValue = (key: string, value: string) => {
    setValues((current) => {
      const next: Data = { ...current, [key]: value };
      if (
        module === "equipment" &&
        key === "ownership" &&
        value === "Hired" &&
        !existing &&
        Number(current.dailyRate) === 0
      )
        next.dailyRate = "";
      if (module === "attendance" && key === "state") {
        next.hours = value === "Present" ? 8 : 0;
        next.overtime = 0;
      }
      if (
        module === "payroll" &&
        ["startDate", "endDate"].includes(key) &&
        current.name === `${current.startDate} – ${current.endDate}`
      )
        next.name = `${next.startDate} – ${next.endDate}`;
      if (
        module === "staff" &&
        key === "startDate" &&
        current.rateEffective === current.startDate
      )
        next.rateEffective = value;
      return next;
    });
  };
  async function submit(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const sendForReview =
      (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ===
      "review";
    const raw = Object.fromEntries(new FormData(e.currentTarget));
    const data: Data = { ...values, ...raw };
    if (module === "daily-reports") data.lines = lines;
    if (module === "payroll") data.adjustments = adjustments;
    if (module === "inventory") data.conversions = conversions;
    const key = createKey;
    setError("");
    setBusy(true);
    try {
      if (forceOffline || !navigator.onLine) {
        if (
          !["daily-reports", "stock", "attendance"].includes(module) ||
          (existing && !["Draft", "Rejected"].includes(existing.status))
        )
          throw new Error(
            "Offline editing is available for daily report, stock and attendance drafts. Approved records stay locked.",
          );
        const attachments = [...(initialDraft?.attachments || [])];
        if (file) {
          if (file.size > 3 * 1024 * 1024)
            throw new Error("Choose an attachment under 3 MB.");
          attachments.push(await storeOfflineFile(snapshot.user.id, file));
        }
        await onQueue({
          key,
          module,
          siteId: site || null,
          data,
          createdAt: initialDraft?.createdAt || new Date().toISOString(),
          recordId: existing?.id || initialDraft?.recordId,
          version: existing?.version || initialDraft?.version,
          attachments,
        });
        onClose();
        return;
      }
      let saved = savedRecord;
      if (!saved) {
        saved = existing
          ? await api(
              `/api/records/${existing.id}`,
              { action: "update", version: existing.version, data },
              "PATCH",
            )
          : await api("/api/records", {
              module,
              data,
              siteId: ["sites", "inventory", "vendors"].includes(module)
                ? null
                : site || null,
              idempotencyKey: key,
            });
        setSavedRecord(saved);
      }
      if (file && saved) {
        const form = new FormData();
        form.append("recordId", saved.id);
        form.append("file", file);
        form.append(
          "idempotencyKey",
          `${createKey}:${file.size}:${file.lastModified}`,
        );
        const res = await fetch("/api/files", { method: "POST", body: form });
        if (!res.ok)
          throw new Error(
            (await res.json()).error +
              " The record is saved; retry the upload here.",
          );
      }
      if (file && saved && module === "staff") {
        const refreshed: Snapshot = await api("/api/records");
        const latest = refreshed.records.find(
          (record) => record.id === saved!.id,
        );
        if (!latest)
          throw new Error(
            "Your saved staff record could not be refreshed. Open it from the list.",
          );
        const keys = new Set([
          ...Object.keys(saved.data),
          ...Object.keys(latest.data),
        ]);
        if (
          [...keys].some(
            (key) =>
              key !== "photoId" &&
              JSON.stringify(saved!.data[key]) !==
                JSON.stringify(latest.data[key]),
          )
        )
          throw new Error(
            "This record changed during the upload. Open the latest record from the list before sending it for review.",
          );
        saved = latest;
        setSavedRecord(latest);
      }
      if (
        sendForReview &&
        saved &&
        ["Draft", "Rejected"].includes(saved.status)
      ) {
        const submitted: ERPRecord = await api(
          `/api/records/${saved.id}`,
          { action: "submit", version: saved.version },
          "PATCH",
        );
        setSavedRecord(submitted);
      }
      await onSaved();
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
      title={`${existing ? (["boq", "budgets", "staff"].includes(existing.module) && approved(existing) ? "Revise" : "Edit") : "New"} ${config.singular}`}
      description={`${snapshot.workspace.project} · ${snapshot.workspace.reference}`}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form
        className="simple-record-form"
        onSubmit={submit}
        onInvalidCapture={(event) => {
          let details = (event.target as HTMLElement).closest("details");
          while (details) {
            details.open = true;
            details = details.parentElement?.closest("details") || null;
          }
        }}
      >
        <div className="modal-body">
          <p className="simple-form-intro">{FORM_HELP[module]}</p>
          {values.replacesId ? (
            <p className="info-note">
              Correcting{" "}
              {snapshot.records.find((r) => r.id === values.replacesId)
                ?.reference || "an earlier record"}
              . The original record stays in its history.
            </p>
          ) : null}
          {!["sites", "inventory", "vendors"].includes(module) && (
            <label className="site-field">
              Site / work front
              <select
                value={site}
                onChange={(e) => setSite(e.target.value)}
                required={module !== "documents"}
                disabled={!!existing}
              >
                <option value="">
                  {module === "documents" ? "Project-wide" : "Select a site"}
                </option>
                {sites.map((r) => (
                  <option key={r.id} value={r.id}>
                    {String(r.data.name)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <fieldset
            className="simple-fieldset"
            disabled={busy || !!savedRecord}
          >
            <RecordFields
              editing={!!existing}
              fields={coreFields}
              values={values}
              snapshot={snapshot}
              site={site}
              categories={customCategories}
              onChange={changeValue}
            />
            {extraFields.length > 0 && (
              <details className="simple-details">
                <summary>
                  More details <span>Optional settings and references</span>
                </summary>
                <RecordFields
                  editing={!!existing}
                  fields={extraFields}
                  values={values}
                  snapshot={snapshot}
                  site={site}
                  categories={customCategories}
                  onChange={changeValue}
                />
              </details>
            )}
          </fieldset>
          {module === "inventory" && (
            <details className="simple-details">
              <summary>
                Other units <span>Optional</span>
              </summary>
              <div className="line-editor">
                <div className="section-label">
                  Unit conversions
                  <button
                    type="button"
                    className="text-link"
                    onClick={() =>
                      setConversions([...conversions, { unit: "", factor: 1 }])
                    }
                  >
                    <Plus size={14} />
                    Add conversion
                  </button>
                </div>
                <p className="settings-copy">
                  The factor is the number of base units in one entry unit.
                  Example: 1 tonne = 1,000 kg.
                </p>
                {conversions.map((c, i) => (
                  <div className="quantity-line" key={i}>
                    <label>
                      Entry unit
                      <input
                        required
                        value={String(c.unit)}
                        onChange={(e) =>
                          setConversions(
                            conversions.map((v, j) =>
                              i === j ? { ...v, unit: e.target.value } : v,
                            ),
                          )
                        }
                      />
                    </label>
                    <label>
                      Base-unit factor
                      <input
                        required
                        type="number"
                        step="any"
                        min="0.000001"
                        value={String(c.factor)}
                        onChange={(e) =>
                          setConversions(
                            conversions.map((v, j) =>
                              i === j ? { ...v, factor: e.target.value } : v,
                            ),
                          )
                        }
                      />
                    </label>
                    <button
                      className="icon-button"
                      type="button"
                      aria-label="Remove conversion"
                      onClick={() =>
                        setConversions(conversions.filter((_, j) => i !== j))
                      }
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>
            </details>
          )}
          {module === "daily-reports" && (
            <div className="line-editor">
              <div className="section-label">
                Work completed
                <button
                  type="button"
                  className="text-link"
                  onClick={() =>
                    setLines([
                      ...lines,
                      { workItemId: "", quantity: "", section: "" },
                    ])
                  }
                >
                  <Plus size={14} />
                  Add item
                </button>
              </div>
              {lines.map((line, i) => (
                <div className="quantity-line" key={i}>
                  <label>
                    BOQ item
                    <select
                      required
                      value={String(line.workItemId)}
                      onChange={(e) =>
                        setLines(
                          lines.map((l, j) =>
                            j === i ? { ...l, workItemId: e.target.value } : l,
                          ),
                        )
                      }
                    >
                      <option value="">Select approved work item</option>
                      {snapshot.records
                        .filter(
                          (r) =>
                            r.module === "boq" &&
                            approved(r) &&
                            r.siteId === site,
                        )
                        .map((r) => (
                          <option key={r.id} value={r.id}>
                            {String(r.data.name)} ({String(r.data.unit)})
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    Quantity
                    <input
                      type="number"
                      min="0.001"
                      step="any"
                      required
                      value={String(line.quantity)}
                      onChange={(e) =>
                        setLines(
                          lines.map((l, j) =>
                            j === i ? { ...l, quantity: e.target.value } : l,
                          ),
                        )
                      }
                    />
                  </label>
                  <label>
                    Location <span className="optional">Optional</span>
                    <input
                      placeholder="e.g. CH 1+200–1+500"
                      value={String(line.section || "")}
                      onChange={(e) =>
                        setLines(
                          lines.map((l, j) =>
                            j === i ? { ...l, section: e.target.value } : l,
                          ),
                        )
                      }
                    />
                  </label>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label="Remove work item"
                    disabled={lines.length === 1}
                    onClick={() => setLines(lines.filter((_, j) => j !== i))}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>
          )}
          {module === "payroll" && (
            <details className="simple-details">
              <summary>
                Allowances and deductions <span>Optional</span>
              </summary>
              <div className="line-editor">
                <div className="section-label">
                  Allowances & deductions
                  <button
                    type="button"
                    className="text-link"
                    onClick={() =>
                      setAdjustments([
                        ...adjustments,
                        { staffId: "", allowance: 0, deduction: 0, reason: "" },
                      ])
                    }
                  >
                    <Plus size={14} />
                    Add adjustment
                  </button>
                </div>
                {adjustments.map((a, i) => (
                  <div className="form-grid adjustment-row" key={i}>
                    <label>
                      Staff
                      <select
                        required
                        value={String(a.staffId)}
                        onChange={(e) =>
                          setAdjustments(
                            adjustments.map((v, j) =>
                              i === j ? { ...v, staffId: e.target.value } : v,
                            ),
                          )
                        }
                      >
                        <option value="">Choose staff</option>
                        {snapshot.records
                          .filter(
                            (r) => r.module === "staff" && r.siteId === site,
                          )
                          .map((r) => (
                            <option key={r.id} value={r.id}>
                              {String(r.data.name)}
                            </option>
                          ))}
                      </select>
                    </label>
                    {["allowance", "deduction", "reason"].map((k) => (
                      <label key={k}>
                        {k}
                        <input
                          required
                          type={k === "reason" ? "text" : "number"}
                          min={0}
                          step="any"
                          value={String(a[k])}
                          onChange={(e) =>
                            setAdjustments(
                              adjustments.map((v, j) =>
                                i === j ? { ...v, [k]: e.target.value } : v,
                              ),
                            )
                          }
                        />
                      </label>
                    ))}
                  </div>
                ))}
                <p className="info-note">
                  <Info size={15} />
                  This run will calculate from approved attendance and
                  effective-dated rates. Review each employee’s formula before
                  submitting.
                </p>
              </div>
            </details>
          )}
          {(config.approval || module === "staff") && (
            <details
              className="simple-details"
              open={module === "documents" || !!file || !!savedRecord}
            >
              <summary>
                {module === "staff" ? "Photo" : "Supporting file"}{" "}
                <span>Optional</span>
              </summary>
              <label className="upload-field">
                <Paperclip size={18} />
                <span>
                  {file
                    ? file.name
                    : module === "staff"
                      ? "Upload staff portrait"
                      : "Attach evidence or supporting document"}
                  <small>
                    {module === "staff"
                      ? "JPG or PNG portrait"
                      : "PDF, JPG, PNG, WebP, CSV, XLSX"}{" "}
                    · maximum 3 MB
                  </small>
                </span>
                <input
                  aria-label="Supporting attachment"
                  type="file"
                  accept={
                    module === "staff"
                      ? ".jpg,.jpeg,.png"
                      : ".pdf,.jpg,.jpeg,.png,.webp,.csv,.xlsx"
                  }
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                />
              </label>
            </details>
          )}
          {error && (
            <p className="form-error" role="alert">
              {savedRecord ? "Your record is saved. " : ""}
              {error}
            </p>
          )}
        </div>
        <div className="modal-footer">
          <span>
            {config.approval
              ? "Saved as draft · approval required"
              : "Saved to your project workspace"}
          </span>
          <button
            className="button secondary"
            type="button"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </button>
          {config.approval &&
            can(snapshot.user, module, "submit") &&
            !forceOffline &&
            !savedRecord && (
              <button
                type="submit"
                name="intent"
                value="review"
                className="button secondary"
                disabled={busy}
              >
                Save & send for review
              </button>
            )}
          <button className="button primary" disabled={busy}>
            {busy ? <LoaderCircle size={15} className="spin" /> : null}
            {savedRecord
              ? file
                ? "Retry attachment"
                : "Refresh list"
              : module === "payroll"
                ? "Calculate payroll"
                : existing &&
                    ["boq", "budgets", "staff"].includes(module) &&
                    approved(existing)
                  ? "Request revision"
                  : "Save record"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
