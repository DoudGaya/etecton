"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  CloudOff,
  ClipboardList,
  Package,
  UsersRound,
  RefreshCw,
  LoaderCircle,
  Trash2,
} from "lucide-react";
import { can, type ModuleKey, type Snapshot } from "@/lib/config";
import {
  offlineContext,
  readQueue,
  patchQueue,
  syncOfflineDraft,
  removeOfflineFiles,
} from "@/lib/offline";
import { RecordEditor, type QueuedDraft } from "./record-editor";
import { Brand, api } from "./ui";
export function OfflineCapture() {
  const [context, setContext] = useState<{
      snapshot: Snapshot;
      cachedAt: string;
    } | null>(null),
    [queue, setQueue] = useState<QueuedDraft[]>([]),
    [editor, setEditor] = useState<ModuleKey | null>(null),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [online, setOnline] = useState(false);
  useEffect(() => {
    queueMicrotask(() => {
      const saved = offlineContext();
      setContext(saved);
      if (saved) setQueue(readQueue(saved.snapshot.user.id));
      setOnline(navigator.onLine);
    });
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  async function sync() {
    if (!context) return;
    setBusy(true);
    setMessage("");
    const before = readQueue(context.snapshot.user.id),
      remaining: QueuedDraft[] = [];
    for (const draft of before) {
      try {
        await syncOfflineDraft(context.snapshot.user.id, draft, api);
      } catch (e) {
        remaining.push({ ...draft, error: (e as Error).message });
      }
    }
    const result = await patchQueue(
      context.snapshot.user.id,
      before,
      remaining,
    );
    setQueue(result);
    if (before.length > remaining.length)
      setMessage(
        `${before.length - remaining.length} draft(s) synced. Sign in to review and submit them.`,
      );
    setBusy(false);
  }
  return (
    <main className="offline-capture-page">
      <header>
        <Brand />
        <Link className="button secondary" href="/">
          Open workspace
        </Link>
      </header>
      <div className="offline-heading">
        <CloudOff size={28} />
        <div>
          <h1>Field capture</h1>
          <p>
            {online ? "Connection available" : "You’re offline"}. Drafts stay on
            this device and are never automatically approved.
          </p>
        </div>
      </div>
      {context ? (
        <>
          <div className="form-context">
            {context.snapshot.workspace.project}
            <span>
              {context.snapshot.user.name} · Cached{" "}
              {new Date(context.cachedAt).toLocaleString()}
            </span>
          </div>
          <div className="offline-actions">
            {(
              [
                {
                  module: "daily-reports",
                  label: "Daily report",
                  icon: ClipboardList,
                },
                { module: "stock", label: "Stock movement", icon: Package },
                { module: "attendance", label: "Attendance", icon: UsersRound },
              ] as const
            )
              .filter((a) => can(context.snapshot.user, a.module, "create"))
              .map(({ module, label, icon: Icon }) => (
                <button
                  className="panel"
                  key={module}
                  onClick={() => setEditor(module)}
                >
                  <Icon size={25} />
                  <h2>{label}</h2>
                  <p>Save a draft for review and safe sync.</p>
                </button>
              ))}
          </div>
          <section className="panel">
            <div className="panel-heading">
              <h2>{queue.length} queued drafts</h2>
              <button
                className="button primary"
                disabled={!online || busy || !queue.length}
                onClick={sync}
              >
                {busy ? (
                  <LoaderCircle className="spin" size={15} />
                ) : (
                  <RefreshCw size={15} />
                )}
                Sync drafts
              </button>
            </div>
            <div className="offline-drafts">
              {queue.map((d) => (
                <div className="queued-draft" key={d.key}>
                  <ClipboardList size={20} />
                  <div>
                    <strong>{d.module}</strong>
                    <small>
                      {String(d.data.date || d.createdAt)} ·{" "}
                      {d.attachments?.length || 0} attachment(s)
                    </small>
                    {d.error && (
                      <p className="form-error">
                        {d.error} Reconnect and open the workspace to resolve
                        this draft.
                      </p>
                    )}
                  </div>
                  <button
                    className="icon-button"
                    aria-label="Discard offline draft"
                    onClick={async () => {
                      await removeOfflineFiles(
                        (d.attachments || []).map((f) => f.id),
                      );
                      setQueue(
                        await patchQueue(
                          context.snapshot.user.id,
                          queue,
                          queue.filter((x) => x.key !== d.key),
                        ),
                      );
                    }}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
              {!queue.length && <p>No pending drafts on this device.</p>}
            </div>
          </section>
          <p className="info-note">
            Keep recording field drafts when your connection drops. Reconnect
            and sync to send them for review. Anything that needs your attention
            will stay here until it is resolved.
          </p>
          {message && (
            <p role="status" className="info-note">
              {message}
            </p>
          )}
          {editor && (
            <RecordEditor
              module={editor}
              snapshot={context.snapshot}
              selectedSite="all"
              forceOffline
              onClose={() => setEditor(null)}
              onSaved={async () => {}}
              onQueue={async (draft) => {
                const next = await patchQueue(context.snapshot.user.id, queue, [
                  ...queue,
                  draft,
                ]);
                setQueue(next);
                setMessage("Draft saved on this device.");
              }}
            />
          )}
        </>
      ) : (
        <section className="panel empty-state">
          <h2>Enable offline capture first</h2>
          <p>
            Sign in while connected, open Offline drafts, and enable this
            trusted device. The field capture page will then be available
            without a connection.
          </p>
          <Link className="button primary" href="/">
            Sign in
          </Link>
        </section>
      )}
    </main>
  );
}
