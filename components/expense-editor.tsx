"use client";

import { useEffect, useId, useState } from "react";
import { ChevronDown, LoaderCircle, MapPin, Plus, Trash2 } from "lucide-react";
import { categories, money, modules, today, type Data } from "@/lib/config";
import { expenseTotal, MAX_EXPENSE_ITEMS } from "@/lib/expense-entry";
import type { RecordEditorProps } from "./record-editor";
import { api, Modal } from "./ui";

type Entry = { id: string; data: Data };
const blankEntry = (): Entry => ({
  id: crypto.randomUUID(),
  data: {
    description: "",
    amount: "",
    vendor: "",
    category: "",
    paymentMethod: "",
    notes: "",
  },
});

export function ExpenseEditor({
  snapshot,
  existing,
  initialDraft,
  selectedSite,
  forceOffline,
  onSaved,
  onClose,
}: RecordEditorProps) {
  const formId = useId();
  const sites = snapshot.records.filter(
    (record) => record.module === "sites" && !record.deleted,
  );
  const [site, setSite] = useState(
    existing?.siteId ||
      initialDraft?.siteId ||
      (selectedSite !== "all" ? selectedSite : sites[0]?.id) ||
      "",
  );
  const [date, setDate] = useState(
    String(existing?.data.date || initialDraft?.data.date || today()),
  );
  const [batchKey] = useState(() => crypto.randomUUID());
  const [entries, setEntries] = useState<Entry[]>(() => {
    const source = initialDraft?.data || existing?.data;
    return [
      source ? { id: crypto.randomUUID(), data: { ...source } } : blankEntry(),
    ];
  });
  const [customCategories, setCustomCategories] = useState<string[]>([]);
  const [busy, setBusy] = useState(false),
    [saved, setSaved] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    api("/api/operations")
      .then((result) => {
        if (active) setCustomCategories(result.config.customCategories || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  function change(id: string, key: string, value: string) {
    setEntries((items) =>
      items.map((item) =>
        item.id === id
          ? { ...item, data: { ...item.data, [key]: value } }
          : item,
      ),
    );
  }
  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (!saved) {
        if (forceOffline || !navigator.onLine)
          throw new Error("Connect to the internet to save these expenses.");
        if (existing)
          await api(
            `/api/records/${existing.id}`,
            {
              action: "update",
              version: existing.version,
              data: { ...entries[0].data, date },
            },
            "PATCH",
          );
        else
          await api("/api/expenses", {
            siteId: site,
            date,
            idempotencyKey: batchKey,
            items: entries,
          });
        setSaved(true);
      }
      await onSaved();
      onClose();
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const total = expenseTotal(entries.map((entry) => entry.data.amount));
  const options = [...new Set([...categories, ...customCategories])];
  return (
    <Modal
      wide
      title={existing ? "Edit expense" : "Record expenses"}
      description={`${snapshot.workspace.project} · ${snapshot.workspace.reference}`}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form className="expense-entry-form" onSubmit={submit}>
        <div className="modal-body">
          <p className="expense-intro">
            Enter what was spent. Add another item for the same day if you need
            to.
          </p>
          <fieldset disabled={busy || saved} className="expense-fieldset">
            <div className="expense-context">
              <label htmlFor={`${formId}-date`}>
                Date
                <input
                  id={`${formId}-date`}
                  type="date"
                  required
                  value={date}
                  onChange={(event) => setDate(event.target.value)}
                />
              </label>
              {sites.length === 1 ? (
                <div className="expense-site">
                  <MapPin size={16} />
                  <div>
                    <small>Site</small>
                    <strong>{String(sites[0].data.name)}</strong>
                  </div>
                </div>
              ) : (
                <label htmlFor={`${formId}-site`}>
                  Site
                  <select
                    id={`${formId}-site`}
                    required
                    disabled={!!existing}
                    value={site}
                    onChange={(event) => setSite(event.target.value)}
                  >
                    <option value="">Choose a site</option>
                    {sites.map((item) => (
                      <option key={item.id} value={item.id}>
                        {String(item.data.name)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <div className="expense-items">
              {entries.map((entry, index) => (
                <section
                  className="expense-item"
                  key={entry.id}
                  aria-label={`Expense ${index + 1}`}
                >
                  <div className="expense-item-main">
                    <span className="expense-item-number" aria-hidden="true">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <label htmlFor={`${formId}-${index}-description`}>
                      Description
                      <input
                        id={`${formId}-${index}-description`}
                        required
                        maxLength={5000}
                        placeholder="e.g. Water for mixing and curing"
                        value={String(entry.data.description || "")}
                        onChange={(event) =>
                          change(entry.id, "description", event.target.value)
                        }
                      />
                    </label>
                    <label htmlFor={`${formId}-${index}-amount`}>
                      Amount (₦)
                      <input
                        id={`${formId}-${index}-amount`}
                        required
                        type="number"
                        inputMode="decimal"
                        min="0.01"
                        max="1000000000000"
                        step="0.01"
                        placeholder="0.00"
                        value={String(entry.data.amount ?? "")}
                        onChange={(event) =>
                          change(entry.id, "amount", event.target.value)
                        }
                      />
                    </label>
                    {!existing && (
                      <button
                        className="icon-button expense-remove"
                        type="button"
                        aria-label={`Remove expense ${index + 1}`}
                        disabled={entries.length === 1}
                        onClick={() =>
                          setEntries((items) =>
                            items.filter((item) => item.id !== entry.id),
                          )
                        }
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                  <details className="expense-details">
                    <summary>
                      More details <span>Optional</span>
                      <ChevronDown size={14} />
                    </summary>
                    <div className="form-grid">
                      <label htmlFor={`${formId}-${index}-payee`}>
                        Paid to <span className="optional">Optional</span>
                        <input
                          id={`${formId}-${index}-payee`}
                          maxLength={500}
                          placeholder="Person or supplier"
                          value={String(entry.data.vendor || "")}
                          onChange={(event) =>
                            change(entry.id, "vendor", event.target.value)
                          }
                        />
                      </label>
                      <label htmlFor={`${formId}-${index}-category`}>
                        Category <span className="optional">Optional</span>
                        <select
                          id={`${formId}-${index}-category`}
                          value={String(entry.data.category || "")}
                          onChange={(event) =>
                            change(entry.id, "category", event.target.value)
                          }
                        >
                          <option value="">Uncategorised</option>
                          {options.map((option) => (
                            <option key={option}>{option}</option>
                          ))}
                        </select>
                      </label>
                      <label htmlFor={`${formId}-${index}-payment`}>
                        Payment method{" "}
                        <span className="optional">Optional</span>
                        <select
                          id={`${formId}-${index}-payment`}
                          value={String(entry.data.paymentMethod || "")}
                          onChange={(event) =>
                            change(
                              entry.id,
                              "paymentMethod",
                              event.target.value,
                            )
                          }
                        >
                          <option value="">Not specified</option>
                          {modules.expenses.fields
                            .find((field) => field.key === "paymentMethod")
                            ?.options?.map((option) => (
                              <option key={option}>{option}</option>
                            ))}
                        </select>
                      </label>
                      <label
                        className="span-two"
                        htmlFor={`${formId}-${index}-notes`}
                      >
                        Note <span className="optional">Optional</span>
                        <textarea
                          id={`${formId}-${index}-notes`}
                          rows={2}
                          maxLength={5000}
                          value={String(entry.data.notes || "")}
                          onChange={(event) =>
                            change(entry.id, "notes", event.target.value)
                          }
                        />
                      </label>
                    </div>
                  </details>
                </section>
              ))}
            </div>
            {!existing && (
              <button
                type="button"
                className="button secondary expense-add"
                disabled={entries.length >= MAX_EXPENSE_ITEMS}
                onClick={() => setEntries((items) => [...items, blankEntry()])}
              >
                <Plus size={16} />
                Add another expense
              </button>
            )}
          </fieldset>
          <div className="expense-total" aria-live="polite" aria-atomic="true">
            <div>
              <strong>Total for this entry</strong>
              <span>
                {entries.length} {entries.length === 1 ? "expense" : "expenses"}
              </span>
            </div>
            <strong>{money(total)}</strong>
          </div>
          {error && (
            <p className="form-error" role="alert">
              {saved
                ? "Your expenses are saved. Refreshing the list failed; try again below. "
                : ""}
              {error}
            </p>
          )}
        </div>
        <div className="modal-footer expense-footer">
          <span>
            {saved ? "Saved successfully" : "Saves as a draft for review"}
          </span>
          <button
            type="button"
            className="button secondary"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </button>
          <button className="button primary" disabled={busy}>
            {busy && <LoaderCircle size={15} className="spin" />}
            {saved
              ? "Refresh list"
              : existing
                ? "Save changes"
                : entries.length === 1
                  ? "Save expense"
                  : `Save ${entries.length} expenses`}
          </button>
        </div>
      </form>
    </Modal>
  );
}
