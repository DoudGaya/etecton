import writeExcel from "write-excel-file/node";
import { AppError } from "./auth";
import { records, getWorkspace, getUsers, getAudit, audit } from "./db";
import { visible, sanitize } from "./engine";
import {
  moduleKeys,
  can,
  type ModuleKey,
  type Data,
  type User,
} from "./config";
import { quantity } from "./metrics";
import { makePdfReport } from "./pdf-reports";
const safe = (value: unknown) => {
  const s =
    typeof value === "object" ? JSON.stringify(value) : String(value ?? "");
  return /^[=+@\-\t\r]/.test(s) ? `'${s}` : s;
};
export async function renderExport(
  user: User,
  params: URLSearchParams,
  origin = process.env.APP_URL || "http://localhost:3000",
): Promise<Response> {
  const moduleName = params.get("module") || "",
    format = params.get("format") || "csv",
    site = params.get("site") || "all",
    from = params.get("from") || "",
    to = params.get("to") || "9999-12-31";
  const ws = (await getWorkspace())!;
  const reportFrom = from || ws.startDate;
  if (moduleName === "all") {
    if (user.role !== "Admin")
      throw new AppError("Administrator access required.", 403);
    await audit(user.id, "Workspace exported", "exports", "all", {});
    return Response.json(
      {
        workspace: ws,
        records: (await records()).map((r) => sanitize(user, r)),
        members: await getUsers(),
        audit: await getAudit(),
        exportedAt: new Date().toISOString(),
      },
      {
        headers: {
          "Content-Disposition": "attachment; filename=etecton-workspace.json",
          "Cache-Control": "private, no-store",
        },
      },
    );
  }
  const key = moduleName === "progress" ? "boq" : (moduleName as ModuleKey);
  if (!moduleKeys.includes(key) || !can(user, key, "export"))
    throw new AppError("Export access is required for this module.", 403);
  if (moduleName === "progress" && !can(user, "daily-reports", "view"))
    throw new AppError(
      "Daily report access is required to export progress.",
      403,
    );
  const all = (await records())
    .filter((r) => visible(user, r))
    .map((r) => sanitize(user, r));
  const rows = all.filter(
    (r) =>
      r.module === key &&
      (site === "all" || r.siteId === site || key === "inventory") &&
      (!r.data.date ||
        (String(r.data.date) >= reportFrom && String(r.data.date) <= to)) &&
      r.status !== "Archived" &&
      (!params.get("id") || r.id === params.get("id")) &&
      (moduleName !== "progress" || r.status === "Approved"),
  );
  const flattened: Data[] = rows.map((r) => {
    const data = { ...r.data };
    if (moduleName === "progress") {
      const cumulative = quantity(r.id, all, to);
      data.actual = cumulative;
      data.remaining = Math.max(0, Number(data.target) - cumulative);
      data.completion = Number(data.target)
        ? (cumulative / Number(data.target)) * 100
        : 0;
      data.opening = quantity(
        r.id,
        all,
        new Date(Date.parse(reportFrom + "T12:00:00Z") - 86400000)
          .toISOString()
          .slice(0, 10),
      );
      data.inPeriod = Number(data.actual) - Number(data.opening);
    }
    return {
      project: ws.project,
      reference: r.reference,
      site: String(
        all.find((s) => s.id === r.siteId)?.data.name || "Project-wide",
      ),
      status: r.status,
      ...data,
    };
  });
  const columns = [...new Set(flattened.flatMap((d) => Object.keys(d)))];
  if (!columns.length) columns.push("reference", "site", "status");
  await audit(user.id, "Exported", moduleName, "export", {
    format,
    site,
    from,
    to,
    count: rows.length,
  });
  if (format === "pdf") {
    const bytes = await makePdfReport(
      user,
      ws,
      moduleName,
      rows,
      flattened,
      reportFrom,
      to,
      origin,
      params.get("employee") || undefined,
      params.get("layout") || "card",
    );
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename=etecton-${moduleName}.pdf`,
        "Cache-Control": "private, no-store",
      },
    });
  }
  if (format === "xlsx") {
    const meta = [
      ["Company", ws.company],
      ["Project", ws.project],
      ["Module", moduleName],
      ["Site scope", site],
      ["From", from],
      ["To", to],
      ["Generated (UTC)", new Date().toISOString()],
      [
        "Status",
        "Each record's status is included. Progress uses approved reports only.",
      ],
    ];
    const sheetData = [
      columns.map((value) => ({ value, fontWeight: "bold" as const })),
      ...flattened.map((row) =>
        columns.map((k) =>
          typeof row[k] === "number" ? Number(row[k]) : safe(row[k]),
        ),
      ),
    ];
    const buffer = await writeExcel([
      {
        sheet: "Report scope",
        data: meta,
        columns: [{ width: 25 }, { width: 60 }],
      },
      {
        sheet: "Records",
        data: sheetData,
        columns: columns.map(() => ({ width: 24 })),
      },
    ]).toBuffer();
    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename=etecton-${moduleName}.xlsx`,
        "Cache-Control": "private, no-store",
      },
    });
  }
  const escape = (v: unknown) => `"${safe(v).replaceAll('"', '""')}"`;
  const csv =
    "\uFEFF" +
    [
      columns.map(escape).join(","),
      ...flattened.map((row) => columns.map((c) => escape(row[c])).join(",")),
    ].join("\r\n");
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename=etecton-${moduleName}.csv`,
      "Cache-Control": "private, no-store",
    },
  });
}
