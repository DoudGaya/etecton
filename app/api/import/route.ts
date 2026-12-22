import { readSheet } from "read-excel-file/node";
import { parse } from "csv-parse/sync";
import { requireUser, assertOrigin, errorResponse, AppError } from "@/lib/auth";
import { importBoq } from "@/lib/engine";
import { transaction, audit, db } from "@/lib/db";
import { can, type Data } from "@/lib/config";
import { randomUUID } from "node:crypto";
export const maxDuration = 60;
export async function POST(request: Request) {
  try {
    assertOrigin(request);
    const user = await requireUser();
    if (user.mustChangePassword)
      throw new AppError("Change your temporary password first.", 403);
    if (!can(user, "boq", "create"))
      throw new AppError("BOQ import access is required.", 403);
    if (request.headers.get("content-type")?.includes("application/json")) {
      const body = await request.json();
      if (
        !Array.isArray(body.rows) ||
        body.rows.length > 300 ||
        !body.rows.length
      )
        throw new AppError("Import between 1 and 300 rows.");
      const result = await transaction(async () => {
        const rows = await importBoq(
          user,
          body.rows as Data[],
          String(body.siteId),
        );
        if (body.importId) {
          const source = await db()
            .prepare(
              "SELECT * FROM import_buffers WHERE id=? AND userId=? AND expires>?",
            )
            .get(String(body.importId), user.id, Date.now());
          if (!source)
            throw new AppError(
              "The import preview expired. Upload the file again.",
            );
          await db()
            .prepare("INSERT INTO attachments VALUES(?,?,?,?,?,?,?)")
            .run(
              randomUUID(),
              rows[0].id,
              String(source.name),
              String(source.mime),
              source.content,
              user.id,
              new Date().toISOString(),
            );
          await db()
            .prepare("DELETE FROM import_buffers WHERE id=?")
            .run(String(body.importId));
        }
        await audit(user.id, "BOQ imported", "boq", "import", {
          count: rows.length,
        });
        return rows;
      });
      return Response.json({ count: result.length });
    }
    const form = await request.formData(),
      file = form.get("file");
    if (!(file instanceof File) || file.size > 3 * 1024 * 1024)
      throw new AppError("Choose a CSV or XLSX file under 3 MB.");
    const bytes = Buffer.from(await file.arrayBuffer());
    let cells: unknown[][];
    if (file.name.endsWith(".csv"))
      cells = parse(bytes.toString("utf8"), {
        bom: true,
        skip_empty_lines: true,
        relax_column_count: false,
        max_record_size: 50000,
      }) as unknown[][];
    else if (file.name.endsWith(".xlsx")) cells = await readSheet(bytes);
    else throw new AppError("Use CSV or XLSX format.");
    if (!cells.length || cells.length > 301)
      throw new AppError(
        "The first worksheet must contain headers and at most 300 rows.",
      );
    const headers = cells[0].map((v) => String(v).trim());
    if (new Set(headers).size !== headers.length || headers.some((h) => !h))
      throw new AppError("Use unique, nonempty column headers.");
    const rows: Data[] = cells
      .slice(1)
      .map((row) =>
        Object.fromEntries(
          headers.map((h, i) => [
            h,
            row[i] instanceof Date
              ? (row[i] as Date).toISOString().slice(0, 10)
              : (row[i] ?? ""),
          ]),
        ),
      )
      .filter((row) => row.name || row.code);
    const id = randomUUID();
    await db()
      .prepare("DELETE FROM import_buffers WHERE expires<?")
      .run(Date.now());
    await db()
      .prepare("INSERT INTO import_buffers VALUES(?,?,?,?,?,?)")
      .run(
        id,
        user.id,
        file.name,
        file.type || "text/csv",
        bytes,
        Date.now() + 3600000,
      );
    return Response.json({ rows, importId: id });
  } catch (e) {
    return errorResponse(e);
  }
}
