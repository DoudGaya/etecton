import { createHash } from "node:crypto";
import { db, parseUser, audit } from "./db";
import { type User, can, type ModuleKey } from "./config";
import { renderExport } from "./export-renderer";
import { AppError } from "./auth";
export const accessFingerprint = (user: User) =>
  createHash("sha256")
    .update(
      JSON.stringify({
        role: user.role,
        sites: [...user.sites].sort(),
        permissions: user.permissions,
        active: user.active,
      }),
    )
    .digest("hex");
export async function runReportJob(id: string) {
  const claimed = await db()
    .prepare(
      "UPDATE report_jobs SET status='Running',finishedAt=? WHERE id=? AND status='Queued'",
    )
    .run(new Date().toISOString(), id);
  if (!claimed.rowsAffected) return;
  const job = (await db()
    .prepare("SELECT * FROM report_jobs WHERE id=?")
    .get(id))!;
  try {
    const row = await db()
      .prepare("SELECT * FROM users WHERE id=? AND active=1")
      .get(job.userId);
    if (!row) throw new AppError("The account is no longer active.", 403);
    const user = parseUser(row),
      filters = JSON.parse(String(job.filters));
    if (filters._access !== accessFingerprint(user))
      throw new AppError("Permissions changed. Generate a new report.", 403);
    delete filters._access;
    const response = await renderExport(user, new URLSearchParams(filters));
    if (!response.ok) throw new Error("Report generation failed.");
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length > 15 * 1024 * 1024)
      throw new AppError(
        "This report exceeds 15 MB. Choose a narrower date or site filter.",
      );
    const mime =
        response.headers.get("Content-Type") || "application/octet-stream",
      name = `etecton-${filters.module}.${filters.format || "csv"}`;
    await db()
      .prepare(
        "UPDATE report_jobs SET status='Ready',content=?,mime=?,name=?,finishedAt=?,error=NULL WHERE id=?",
      )
      .run(bytes, mime, name, new Date().toISOString(), id);
    await audit(user.id, "Background report ready", "reports", id, {
      module: filters.module,
      bytes: bytes.length,
    });
  } catch (e) {
    await db()
      .prepare(
        "UPDATE report_jobs SET status='Failed',error=?,finishedAt=? WHERE id=?",
      )
      .run(
        e instanceof Error ? e.message : "Report failed",
        new Date().toISOString(),
        id,
      );
  }
}
export function assertReportAccess(
  user: User,
  filters: Record<string, string>,
) {
  const key =
    filters.module === "progress" ? "boq" : (filters.module as ModuleKey);
  if (filters._access !== accessFingerprint(user) || !can(user, key, "export"))
    throw new AppError("Your permissions changed. Generate a new report.", 403);
}
