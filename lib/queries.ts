import { z } from "zod";
import { moduleKeys, can, type User, type ERPRecord } from "./config";
import { db } from "./db";
import { sanitize } from "./engine";
import { AppError } from "./auth";
import type { InValue } from "@libsql/client";
export async function listRecords(user: User, params: URLSearchParams) {
  const moduleName = z.enum(moduleKeys).parse(params.get("module"));
  if (!can(user, moduleName, "view"))
    throw new AppError("You cannot view this module.", 403);
  const page = Math.max(
      0,
      Math.min(1000000, Math.floor(Number(params.get("page"))) || 0),
    ),
    limit = Math.min(
      100,
      Math.max(1, Math.floor(Number(params.get("limit"))) || 12),
    );
  const args: InValue[] = [moduleName];
  const conditions = ["module=?", "deleted=0", "status<>'Archived'"];
  const where = (sql: string, ...values: InValue[]) => {
    conditions.push(sql);
    args.push(...values);
  };
  if (user.sites.length) {
    const marks = user.sites.map(() => "?").join(",");
    if (moduleName === "sites") where(`id IN (${marks})`, ...user.sites);
    else if (moduleName === "stock")
      where(
        `((status IN ('Approved','Paid') AND (siteId IN (${marks}) OR json_extract(data,'$.destinationId') IN (${marks}))) OR (siteId IN (${marks}) AND (json_extract(data,'$.type')<>'Transfer' OR json_extract(data,'$.destinationId') IN (${marks}))))`,
        ...user.sites,
        ...user.sites,
        ...user.sites,
        ...user.sites,
      );
    else if (!["inventory", "vendors"].includes(moduleName))
      where(
        moduleName === "documents"
          ? `(siteId IN (${marks}) OR siteId IS NULL)`
          : `siteId IN (${marks})`,
        ...user.sites,
      );
  }
  if (user.role === "Viewer") {
    where("status IN ('Approved','Paid')");
    if (moduleName === "documents")
      where("json_extract(data,'$.shared')='Shared'");
  }
  if (
    moduleName === "tasks" &&
    !["Admin", "Project manager", "Director"].includes(user.role)
  )
    where("json_extract(data,'$.assignedTo')=?", user.id);
  const site = params.get("site");
  if (
    site &&
    site !== "all" &&
    !["inventory", "vendors"].includes(moduleName)
  ) {
    if (moduleName === "sites") where("id=?", site);
    else if (moduleName === "stock")
      where("(siteId=? OR json_extract(data,'$.destinationId')=?)", site, site);
    else where("(siteId=? OR siteId IS NULL)", site);
  }
  const status = params.get("status");
  if (status && status !== "All records") where("status=?", status);
  for (const [key, comparison] of [
    ["from", ">="],
    ["to", "<="],
  ]) {
    const value = params.get(key);
    if (value) {
      z.string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .parse(value);
      where(
        `(json_extract(data,'$.date') IS NULL OR json_extract(data,'$.date') ${comparison} ?)`,
        value,
      );
    }
  }
  const search = (params.get("search") || "")
    .trim()
    .slice(0, 200)
    .toLowerCase();
  if (search) {
    const value = `%${search.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_")}%`;
    const fields =
      moduleName === "staff"
        ? ["name", "staffNumber", "trade", "state"]
        : [
            "name",
            "description",
            "code",
            "vendor",
            "custodian",
            "staffNumber",
            "category",
            "type",
          ];
    where(
      `(lower(reference) LIKE ? ESCAPE '\\' OR ${fields.map((f) => `lower(COALESCE(NULLIF(trim(json_extract(data,'$.${f}')),''),${moduleName === "expenses" && f === "category" ? "'Uncategorised'" : "''"})) LIKE ? ESCAPE '\\'`).join(" OR ")})`,
      ...Array(fields.length + 1).fill(value),
    );
  }
  const clause = conditions.join(" AND "),
    total = Number(
      (
        await db()
          .prepare(`SELECT COUNT(*) AS n FROM records WHERE ${clause}`)
          .get(...args)
      )?.n || 0,
    );
  const direction = params.get("ascending") === "true" ? "ASC" : "DESC";
  const rows = await db()
    .prepare(
      `SELECT * FROM records WHERE ${clause} ORDER BY createdAt ${direction},reference ${direction} LIMIT ? OFFSET ?`,
    )
    .all(...args, limit, page * limit);
  return {
    records: rows.map((row) =>
      sanitize(user, {
        ...row,
        data: JSON.parse(String(row.data)),
        deleted: !!row.deleted,
      } as unknown as ERPRecord),
    ),
    total,
    page,
    limit,
  };
}
