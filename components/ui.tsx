"use client";
import { useEffect, useRef, type ReactNode } from "react";
import Image from "next/image";
import { brand } from "@/lib/brand";
import { X, ArrowUpRight, Inbox, LoaderCircle } from "lucide-react";
import type { Status } from "@/lib/config";
export function Brand({ small = false }: { small?: boolean }) {
  return (
    <span className={`brand${small ? " small" : ""}`}>
      <Image
        src={small ? brand.icon : brand.logo}
        alt={brand.name}
        width={small ? 1254 : 2172}
        height={small ? 1254 : 724}
        unoptimized
      />
    </span>
  );
}
export function Badge({ status }: { status: Status | string }) {
  return (
    <span
      className={`badge badge-${status.toLowerCase().replaceAll(" ", "-")}`}
    >
      <i />
      {status === "Rejected" ? "Returned" : status}
    </span>
  );
}
export function Avatar({ name, size = "" }: { name: string; size?: string }) {
  return (
    <span className={`avatar ${size}`} aria-hidden="true">
      {name
        .split(" ")
        .slice(0, 2)
        .map((s) => s[0])
        .join("")}
    </span>
  );
}
export function Modal({
  title,
  description,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`modal ${wide ? "modal-wide" : ""}`}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-head">
        <div>
          <h2>{title}</h2>
          {description && <p>{description}</p>}
        </div>
        <button
          className="icon-button"
          onClick={onClose}
          aria-label="Close dialog"
        >
          <X size={19} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Empty({
  title = "Nothing here yet",
  description = "Create your first record to get started.",
  action,
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <span>
        <Inbox size={25} strokeWidth={1.4} />
      </span>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}
export function Metric({
  label,
  value,
  note,
  icon,
  trend,
}: {
  label: string;
  value: string;
  note: string;
  icon: ReactNode;
  trend?: string;
}) {
  return (
    <div className="metric-card">
      <div className="metric-label">
        {label}
        {icon}
      </div>
      <div className="metric-value">{value}</div>
      <div className="metric-note">
        {trend && (
          <span>
            <ArrowUpRight size={12} />
            {trend}
          </span>
        )}
        {note}
      </div>
    </div>
  );
}
export function Loading() {
  return (
    <div className="page-loading">
      <Brand />
      <LoaderCircle className="spin" size={22} />
      <span>Opening your workspace…</span>
    </div>
  );
}
export async function api(url: string, data?: unknown, method = "POST") {
  const response = await fetch(url, {
    method: data ? method : "GET",
    headers: data ? { "Content-Type": "application/json" } : undefined,
    body: data ? JSON.stringify(data) : undefined,
  });
  const result = await response.json();
  if (!response.ok)
    throw Object.assign(new Error(result.error || "Something went wrong."), {
      status: response.status,
    });
  return result;
}
