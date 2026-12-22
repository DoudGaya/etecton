import {
  createClient,
  type Client,
  type InValue,
  type Transaction,
  type InStatement,
} from "@libsql/client";
import { AsyncLocalStorage } from "node:async_hooks";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { Data, ERPRecord, Workspace, User, Audit } from "./config";
const context = new AsyncLocalStorage<Transaction>();
const globalDb = globalThis as unknown as {
  erpDb?: Client;
  erpReady?: Promise<void>;
  erpSchemaVersion?: number;
};
function client() {
  if (globalDb.erpDb) return globalDb.erpDb;
  const remote = process.env.TURSO_DATABASE_URL;
  if (process.env.VERCEL && !remote)
    throw new Error(
      "Configure TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in Vercel before using the ERP.",
    );
  const file =
    process.env.DATABASE_PATH ||
    path.join(process.cwd(), "data", "etecton.sqlite");
  if (!remote) mkdirSync(path.dirname(file), { recursive: true });
  const database = createClient({
    url: remote || `file:${file.replaceAll("\\", "/")}`,
    authToken: process.env.TURSO_AUTH_TOKEN,
  });
  globalDb.erpDb = database;
  return database;
}
export async function initialize() {
  if (globalDb.erpReady && globalDb.erpSchemaVersion === 2)
    return globalDb.erpReady;
  globalDb.erpSchemaVersion = 2;
  const database = client();
  globalDb.erpReady = database
    .executeMultiple(
      `PRAGMA foreign_keys=ON;
 CREATE TABLE IF NOT EXISTS settings (id TEXT PRIMARY KEY, value TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL COLLATE NOCASE, role TEXT NOT NULL, password TEXT NOT NULL, sites TEXT NOT NULL DEFAULT '[]', active INTEGER NOT NULL DEFAULT 1, mfaSecret TEXT, permissions TEXT NOT NULL DEFAULT '{}', approvalLimit REAL NOT NULL DEFAULT 0, mustChangePassword INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, userId TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY, module TEXT NOT NULL, reference TEXT UNIQUE NOT NULL, siteId TEXT, status TEXT NOT NULL DEFAULT 'Draft', data TEXT NOT NULL, createdBy TEXT NOT NULL, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, deleted INTEGER NOT NULL DEFAULT 0, comment TEXT);
 CREATE INDEX IF NOT EXISTS records_scope ON records(module,siteId,status,deleted);
 CREATE INDEX IF NOT EXISTS records_date ON records(module,json_extract(data,'$.date'),siteId,deleted);
 CREATE TABLE IF NOT EXISTS audit (id TEXT PRIMARY KEY, actor TEXT NOT NULL, action TEXT NOT NULL, module TEXT NOT NULL, recordId TEXT NOT NULL, detail TEXT NOT NULL, createdAt TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS attachments (id TEXT PRIMARY KEY, recordId TEXT NOT NULL REFERENCES records(id), name TEXT NOT NULL, mime TEXT NOT NULL, content BLOB NOT NULL, createdBy TEXT NOT NULL, createdAt TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS notifications (id TEXT PRIMARY KEY, userId TEXT NOT NULL REFERENCES users(id), title TEXT NOT NULL, body TEXT NOT NULL, module TEXT NOT NULL, read INTEGER NOT NULL DEFAULT 0, createdAt TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS email_outbox (notificationId TEXT PRIMARY KEY REFERENCES notifications(id), userId TEXT NOT NULL REFERENCES users(id), status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS import_buffers (id TEXT PRIMARY KEY,userId TEXT NOT NULL,name TEXT NOT NULL,mime TEXT NOT NULL,content BLOB NOT NULL,expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS attempts (key TEXT PRIMARY KEY, count INTEGER NOT NULL, reset INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS idempotency (key TEXT PRIMARY KEY, userId TEXT NOT NULL, recordId TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS reminder_keys (id TEXT PRIMARY KEY, createdAt TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS attendance_events (id TEXT PRIMARY KEY,staffId TEXT NOT NULL,siteId TEXT NOT NULL,date TEXT NOT NULL,type TEXT NOT NULL,actor TEXT NOT NULL,createdAt TEXT NOT NULL,UNIQUE(staffId,date,type));
 CREATE TABLE IF NOT EXISTS report_jobs (id TEXT PRIMARY KEY,userId TEXT NOT NULL,filters TEXT NOT NULL,status TEXT NOT NULL,content BLOB,mime TEXT,name TEXT,error TEXT,createdAt TEXT NOT NULL,finishedAt TEXT);
 CREATE TABLE IF NOT EXISTS recovery_codes (id TEXT PRIMARY KEY,userId TEXT NOT NULL,hash TEXT NOT NULL,used INTEGER NOT NULL DEFAULT 0);
 INSERT INTO settings(id,value) VALUES('schema-version','2') ON CONFLICT(id) DO UPDATE SET value=excluded.value;`,
    )
    .then(() => {})
    .catch((error) => {
      globalDb.erpReady = undefined;
      throw error;
    });
  return globalDb.erpReady;
}
export function db() {
  return {
    prepare(sql: string) {
      const execute = async (args: InValue[]) => {
        await initialize();
        return (context.getStore() || client()).execute({ sql, args });
      };
      return {
        get: async (...args: InValue[]) => {
          const row = (await execute(args)).rows[0];
          return row ? { ...row } : undefined;
        },
        all: async (...args: InValue[]) =>
          (await execute(args)).rows.map((row) => ({ ...row })),
        run: async (...args: InValue[]) => execute(args),
      };
    },
  };
}
export async function transaction<T>(fn: () => Promise<T>): Promise<T> {
  await initialize();
  if (context.getStore()) return fn();
  const tx = await client().transaction("write");
  try {
    const result = await context.run(tx, fn);
    await tx.commit();
    return result;
  } catch (error) {
    await tx.rollback();
    throw error;
  } finally {
    tx.close();
  }
}
export async function getWorkspace(): Promise<Workspace | null> {
  const row = (await db()
    .prepare("SELECT value FROM settings WHERE id='workspace'")
    .get()) as unknown as { value: string } | undefined;
  return row ? JSON.parse(row.value) : null;
}
export async function saveWorkspace(workspace: Workspace) {
  await db()
    .prepare(
      "INSERT INTO settings(id,value) VALUES('workspace',?) ON CONFLICT(id) DO UPDATE SET value=excluded.value",
    )
    .run(JSON.stringify(workspace));
}
export function parseUser(row: Record<string, unknown>): User {
  return {
    id: String(row.id),
    name: String(row.name),
    email: String(row.email),
    role: row.role as User["role"],
    sites: JSON.parse(String(row.sites)),
    active: !!row.active,
    mfa: !!row.mfaSecret,
    permissions: JSON.parse(String(row.permissions)),
    approvalLimit: Number(row.approvalLimit),
    mustChangePassword: !!row.mustChangePassword,
  };
}
export async function getUsers(): Promise<User[]> {
  return (
    (await db().prepare("SELECT * FROM users").all()) as Record<
      string,
      unknown
    >[]
  ).map(parseUser);
}
function parseRecord(row: Record<string, unknown>): ERPRecord {
  return {
    ...row,
    data: JSON.parse(String(row.data)),
    deleted: !!row.deleted,
  } as unknown as ERPRecord;
}
export async function records(): Promise<ERPRecord[]> {
  return (
    (await db()
      .prepare("SELECT * FROM records WHERE deleted=0 ORDER BY createdAt DESC")
      .all()) as Record<string, unknown>[]
  ).map(parseRecord);
}
export async function record(id: string) {
  const row = await db()
    .prepare("SELECT * FROM records WHERE id=? AND deleted=0")
    .get(id);
  return row ? parseRecord(row) : null;
}
export async function insertRecord(
  module: ERPRecord["module"],
  data: Data,
  siteId: string | null,
  createdBy: string,
  status: ERPRecord["status"] = "Draft",
  id = randomUUID(),
): Promise<ERPRecord> {
  const count =
    (
      (await db()
        .prepare("SELECT COUNT(*) AS n FROM records WHERE module=?")
        .get(module)) as unknown as { n: number }
    ).n + 1;
  const prefix = referencePrefix(module);
  const reference = `${prefix}-${String(count).padStart(4, "0")}`;
  const now = new Date().toISOString();
  await db()
    .prepare(
      "INSERT INTO records(id,module,reference,siteId,status,data,createdBy,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?,?,?)",
    )
    .run(
      id,
      module,
      reference,
      siteId,
      status,
      JSON.stringify(data),
      createdBy,
      now,
      now,
    );
  return (await record(id))!;
}
export function referencePrefix(module: ERPRecord["module"]) {
  return (
    (
      {
        "daily-reports": "DR",
        expenses: "EXP",
        inventory: "MAT",
        attendance: "ATT",
        procurement: "PO",
        payroll: "PAY",
        advances: "ADV",
        stores: "WH",
        "stock-counts": "CNT",
        "payroll-adjustments": "ADJ",
        "resource-transfers": "TRF",
        norms: "NRM",
      } as Record<string, string>
    )[module] || module.slice(0, 3).toUpperCase()
  );
}
export async function executeBatch(statements: InStatement[]) {
  await initialize();
  for (let i = 0; i < statements.length; i += 100) {
    const slice = statements.slice(i, i + 100),
      tx = context.getStore();
    if (tx) await tx.batch(slice);
    else await client().batch(slice, "write");
  }
}
export async function insertRecordsBatch(
  inputs: {
    module: ERPRecord["module"];
    data: Data;
    siteId: string | null;
    createdBy: string;
    status?: ERPRecord["status"];
    id?: string;
  }[],
): Promise<ERPRecord[]> {
  return transaction(async () => {
    const counts = new Map<string, number>();
    const existing = await db()
      .prepare("SELECT module,COUNT(*) AS n FROM records GROUP BY module")
      .all();
    for (const row of existing) counts.set(String(row.module), Number(row.n));
    const output: ERPRecord[] = inputs.map((input) => {
      const n = (counts.get(input.module) || 0) + 1;
      counts.set(input.module, n);
      const now = new Date().toISOString();
      return {
        id: input.id || randomUUID(),
        module: input.module,
        reference: `${referencePrefix(input.module)}-${String(n).padStart(4, "0")}`,
        siteId: input.siteId,
        status: input.status || "Draft",
        data: input.data,
        createdBy: input.createdBy,
        createdAt: now,
        updatedAt: now,
        version: 1,
        deleted: false,
      };
    });
    await executeBatch(
      output.map((r) => ({
        sql: "INSERT INTO records(id,module,reference,siteId,status,data,createdBy,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?,?,?)",
        args: [
          r.id,
          r.module,
          r.reference,
          r.siteId,
          r.status,
          JSON.stringify(r.data),
          r.createdBy,
          r.createdAt,
          r.updatedAt,
        ],
      })),
    );
    return output;
  });
}
export async function writeRecord(r: ERPRecord) {
  await db()
    .prepare(
      "UPDATE records SET data=?,status=?,siteId=?,version=version+1,updatedAt=?,deleted=?,comment=? WHERE id=? AND version=?",
    )
    .run(
      JSON.stringify(r.data),
      r.status,
      r.siteId,
      new Date().toISOString(),
      r.deleted ? 1 : 0,
      r.comment || null,
      r.id,
      r.version,
    );
}
export async function audit(
  actor: string,
  action: string,
  module: string,
  recordId: string,
  detail: Data,
) {
  await db()
    .prepare("INSERT INTO audit VALUES(?,?,?,?,?,?,?)")
    .run(
      randomUUID(),
      actor,
      action,
      module,
      recordId,
      JSON.stringify(detail),
      new Date().toISOString(),
    );
}
export async function getAudit(): Promise<Audit[]> {
  return (await db()
    .prepare("SELECT * FROM audit ORDER BY createdAt DESC LIMIT 500")
    .all()) as unknown as Audit[];
}
export async function notify(
  userId: string,
  title: string,
  body: string,
  module: string,
) {
  if (!(await db().prepare("SELECT id FROM users WHERE id=?").get(userId)))
    return;
  const notificationId = randomUUID();
  await db()
    .prepare(
      "INSERT INTO notifications(id,userId,title,body,module,createdAt) VALUES(?,?,?,?,?,?)",
    )
    .run(notificationId, userId, title, body, module, new Date().toISOString());
  const row = await db()
    .prepare("SELECT value FROM settings WHERE id=?")
    .get(`notifications:${userId}`);
  if (row && JSON.parse(String(row.value)).email)
    await db()
      .prepare("INSERT INTO email_outbox(notificationId,userId) VALUES(?,?)")
      .run(notificationId, userId);
}
