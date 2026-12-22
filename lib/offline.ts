import type { Snapshot, ERPRecord } from "./config";
import type { QueuedDraft } from "@/components/record-editor";
const contextKey = "etecton-offline-context";
export const queueKey = (userId: string) => `etecton-drafts:${userId}`;
export function readQueue(userId: string): QueuedDraft[] {
  try {
    return JSON.parse(localStorage.getItem(queueKey(userId)) || "[]");
  } catch {
    return [];
  }
}
export async function patchQueue(
  userId: string,
  before: QueuedDraft[],
  next: QueuedDraft[],
) {
  const update = () => {
    const current = readQueue(userId),
      removed = new Set(
        before
          .filter((b) => !next.some((n) => n.key === b.key))
          .map((d) => d.key),
      );
    const changed = next.filter(
      (n) =>
        JSON.stringify(n) !==
        JSON.stringify(before.find((b) => b.key === n.key)),
    );
    const map = new Map(
      current.filter((d) => !removed.has(d.key)).map((d) => [d.key, d]),
    );
    for (const draft of changed) map.set(draft.key, draft);
    const result = [...map.values()].sort((a, b) =>
      a.createdAt.localeCompare(b.createdAt),
    );
    localStorage.setItem(queueKey(userId), JSON.stringify(result));
    return result;
  };
  return navigator.locks
    ? navigator.locks.request(`etecton-queue:${userId}`, update)
    : update();
}
export async function cacheOfflineContext(snapshot: Snapshot) {
  const allowed = new Set([
    "sites",
    "boq",
    "inventory",
    "staff",
    "stores",
    "daily-reports",
  ]);
  const records = snapshot.records
    .filter(
      (r) =>
        allowed.has(r.module) &&
        (!["boq", "staff"].includes(r.module) || r.status === "Approved"),
    )
    .map((r) => {
      const keys =
        r.module === "staff"
          ? ["name", "staffNumber", "trade", "state"]
          : r.module === "inventory"
            ? ["name", "code", "unit", "conversions"]
            : r.module === "daily-reports"
              ? ["date", "shift", "description"]
              : Object.keys(r.data);
      return {
        ...r,
        data: Object.fromEntries(
          keys
            .filter((k) => r.data[k] !== undefined)
            .map((k) => [k, r.data[k]]),
        ),
      };
    });
  const cached: Snapshot = {
    ...snapshot,
    workspace: { ...snapshot.workspace, budget: 0 },
    records,
    users: [],
    audit: [],
    notifications: [],
  };
  await registerOffline();
  localStorage.setItem(
    contextKey,
    JSON.stringify({ snapshot: cached, cachedAt: new Date().toISOString() }),
  );
  localStorage.setItem(`etecton-offline-enabled:${snapshot.user.id}`, "true");
}
export function offlineContext(): {
  snapshot: Snapshot;
  cachedAt: string;
} | null {
  try {
    return JSON.parse(localStorage.getItem(contextKey) || "null");
  } catch {
    return null;
  }
}
export function forgetOfflineContext() {
  localStorage.removeItem(contextKey);
}
export async function registerOffline() {
  if (!("serviceWorker" in navigator))
    throw new Error("Offline capture is not supported in this browser.");
  const existing = await navigator.serviceWorker.getRegistration("/");
  if (!existing)
    await navigator.serviceWorker.register("/sw.js", {
      scope: "/",
      updateViaCache: "none",
    });
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(
      () =>
        reject(
          new Error(
            "Offline capture is not ready. Reconnect and try enabling this device again.",
          ),
        ),
      20000,
    );
    navigator.serviceWorker.ready.then(
      () => {
        clearTimeout(timer);
        resolve();
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}
function openFileDb() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("etecton-offline", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("files", { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
export async function storeOfflineFile(userId: string, file: File) {
  const database = await openFileDb(),
    id = crypto.randomUUID();
  await new Promise<void>((resolve, reject) => {
    const tx = database.transaction("files", "readwrite");
    tx.objectStore("files").put({ id, userId, file });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  database.close();
  return { id, name: file.name, type: file.type, size: file.size };
}
export async function readOfflineFile(userId: string, id: string) {
  const database = await openFileDb();
  const row = await new Promise<{ userId: string; file: File } | undefined>(
    (resolve, reject) => {
      const request = database
        .transaction("files", "readonly")
        .objectStore("files")
        .get(id);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    },
  );
  database.close();
  if (!row || row.userId !== userId)
    throw new Error(
      "The queued attachment is missing from this device. Reattach it before syncing.",
    );
  return row.file;
}
export async function removeOfflineFiles(ids: string[]) {
  const database = await openFileDb();
  await new Promise<void>((resolve, reject) => {
    const tx = database.transaction("files", "readwrite");
    for (const id of ids) tx.objectStore("files").delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  database.close();
}
export async function syncOfflineDraft(
  userId: string,
  draft: QueuedDraft,
  request: (url: string, data?: unknown, method?: string) => Promise<ERPRecord>,
) {
  let saved: ERPRecord;
  if (draft.syncedRecordId) {
    saved = { id: draft.syncedRecordId } as ERPRecord;
  } else {
    saved = draft.recordId
      ? await request(
          `/api/records/${draft.recordId}`,
          { action: "update", data: draft.data, version: draft.version },
          "PATCH",
        )
      : await request("/api/records", {
          module: draft.module,
          siteId: draft.siteId,
          data: draft.data,
          idempotencyKey: draft.key,
        });
    draft.syncedRecordId = saved.id;
    const current = readQueue(userId);
    await patchQueue(
      userId,
      current,
      current.map((d) =>
        d.key === draft.key ? { ...d, syncedRecordId: saved.id } : d,
      ),
    );
  }
  for (const file of draft.attachments || []) {
    const form = new FormData();
    form.append("recordId", saved.id);
    form.append("file", await readOfflineFile(userId, file.id));
    form.append("idempotencyKey", file.id);
    const response = await fetch("/api/files", { method: "POST", body: form });
    if (!response.ok)
      throw new Error(
        (await response.json()).error || "Attachment upload failed.",
      );
  }
  await removeOfflineFiles((draft.attachments || []).map((f) => f.id));
  return saved;
}
