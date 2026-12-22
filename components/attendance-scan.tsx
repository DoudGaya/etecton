"use client";
import { useState } from "react";
import { api } from "./ui";
export function AttendanceScan({ token }: { token: string }) {
  const [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  async function scan(type: "In" | "Out") {
    setBusy(true);
    try {
      await api("/api/attendance-scan", { token, type });
      setMessage(
        `Check-${type.toLowerCase()} saved as a draft for supervisor review.`,
      );
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="scan-actions">
      <p>Supervisor attendance capture</p>
      <div className="inline-actions">
        <button
          className="button primary"
          disabled={busy}
          onClick={() => scan("In")}
        >
          Check in
        </button>
        <button
          className="button secondary"
          disabled={busy}
          onClick={() => scan("Out")}
        >
          Check out
        </button>
      </div>
      {message && <p role="status">{message}</p>}
    </div>
  );
}
