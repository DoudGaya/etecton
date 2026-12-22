"use client";
import { useState } from "react";
import type { Data, ERPRecord } from "@/lib/config";
import type { QueuedDraft } from "./record-editor";
import { Modal } from "./ui";
export function OfflineConflict({
  draft,
  latest,
  onClose,
  onMerge,
}: {
  draft: QueuedDraft;
  latest: ERPRecord;
  onClose: () => void;
  onMerge: (data: Data) => void;
}) {
  const [choices, setChoices] = useState<Record<string, string>>({});
  const keys = [
    ...new Set([...Object.keys(draft.data), ...Object.keys(latest.data)]),
  ].filter(
    (key) =>
      !key.startsWith("approved") &&
      !["reviewedBy", "approvalPlan"].includes(key),
  );
  const display = (v: unknown) =>
    typeof v === "object" ? JSON.stringify(v) : String(v ?? "—");
  return (
    <Modal
      wide
      title="Review changed record"
      description={`Server version ${latest.version} · Local draft version ${draft.version}. Choose which values to keep before editing.`}
      onClose={onClose}
    >
      <div className="modal-body">
        <div className="info-note">
          Your draft remains on this device until you save and sync the reviewed
          version.
        </div>
        <div className="table-scroll">
          <table className="conflict-table">
            <thead>
              <tr>
                <th>Field</th>
                <th>On server</th>
                <th>On this device</th>
                <th>Keep</th>
              </tr>
            </thead>
            <tbody>
              {keys.map((key) => (
                <tr key={key}>
                  <td>{key}</td>
                  <td>
                    <span
                      style={{
                        whiteSpace: "pre-wrap",
                        overflowWrap: "anywhere",
                      }}
                    >
                      {display(latest.data[key])}
                    </span>
                  </td>
                  <td>
                    <span
                      style={{
                        whiteSpace: "pre-wrap",
                        overflowWrap: "anywhere",
                      }}
                    >
                      {display(draft.data[key])}
                    </span>
                  </td>
                  <td>
                    <select
                      aria-label={`Keep ${key}`}
                      value={choices[key] || "local"}
                      onChange={(e) =>
                        setChoices({ ...choices, [key]: e.target.value })
                      }
                    >
                      <option value="local">Device value</option>
                      <option value="server">Server value</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="modal-footer">
        <button className="button secondary" onClick={onClose}>
          Cancel
        </button>
        <button
          className="button primary"
          onClick={() =>
            onMerge(
              Object.fromEntries(
                keys.map((key) => [
                  key,
                  choices[key] === "server"
                    ? latest.data[key]
                    : draft.data[key],
                ]),
              ),
            )
          }
        >
          Review merged draft
        </button>
      </div>
    </Modal>
  );
}
