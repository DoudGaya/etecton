"use client";
import { Printer } from "lucide-react";
export function PrintButton() {
  return (
    <button
      className="button primary no-print print-action"
      onClick={() => window.print()}
    >
      <Printer size={15} />
      Print / Save as PDF
    </button>
  );
}
