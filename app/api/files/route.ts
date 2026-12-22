import { randomUUID } from "node:crypto";
import { requireUser, assertOrigin, errorResponse, AppError } from "@/lib/auth";
import { record, db, audit, transaction, writeRecord } from "@/lib/db";
import { visible } from "@/lib/engine";
import { can, salaryAccess } from "@/lib/config";
import { createHash } from "node:crypto";
import { assertProjectOpen } from "@/lib/record-rules";
export async function GET(request: Request) {
  try {
    const user = await requireUser();
    const params = new URL(request.url).searchParams;
    const id = params.get("id");
    if (id) {
      const file = await db()
        .prepare("SELECT * FROM attachments WHERE id=?")
        .get(id);
      if (!file) throw new AppError("File not found.", 404);
      const r = await record(String(file.recordId));
      if (!r || !visible(user, r)) throw new AppError("File not found.", 404);
      if (r.module === "staff" && !salaryAccess(user) && r.data.photoId !== id)
        throw new AppError("File not found.", 404);
      return new Response(new Uint8Array(file.content as ArrayBuffer), {
        headers: {
          "Content-Type": String(file.mime),
          "Content-Disposition": `${params.get("inline") === "true" && ["image/png", "image/jpeg"].includes(String(file.mime)) ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(String(file.name))}`,
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    const recordId = params.get("recordId") || "";
    const r = await record(recordId);
    if (!r || !visible(user, r)) throw new AppError("Record not found.", 404);
    if (r.module === "staff" && !salaryAccess(user))
      return Response.json(
        r.data.photoId
          ? await db()
              .prepare(
                "SELECT id,name,mime,createdAt FROM attachments WHERE id=?",
              )
              .all(String(r.data.photoId))
          : [],
      );
    return Response.json(
      await db()
        .prepare(
          "SELECT id,name,mime,createdAt FROM attachments WHERE recordId=? ORDER BY createdAt DESC",
        )
        .all(recordId),
    );
  } catch (e) {
    return errorResponse(e);
  }
}
export async function POST(request: Request) {
  try {
    assertOrigin(request);
    const user = await requireUser();
    await assertProjectOpen();
    if (user.mustChangePassword)
      throw new AppError("Change your temporary password first.", 403);
    const form = await request.formData(),
      r = await record(String(form.get("recordId"))),
      file = form.get("file");
    if (!r || !visible(user, r) || !can(user, r.module, "edit"))
      throw new AppError("You cannot upload to this record.", 403);
    if (!["Draft", "Rejected"].includes(r.status) && r.module !== "staff")
      throw new AppError(
        "Attachments can only be added to drafts or returned records.",
      );
    if (!(file instanceof File) || !file.size || file.size > 3 * 1024 * 1024)
      throw new AppError("Choose a file under 3 MB.");
    const allowed = [
      "application/pdf",
      "image/jpeg",
      "image/png",
      "image/webp",
      "text/csv",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ];
    if (!allowed.includes(file.type))
      throw new AppError("Upload a PDF, image, CSV, or XLSX file.");
    if (
      r.module === "staff" &&
      (!salaryAccess(user) || !["image/png", "image/jpeg"].includes(file.type))
    )
      throw new AppError(
        "HR access and a PNG or JPEG portrait are required.",
        403,
      );
    const bytes = Buffer.from(await file.arrayBuffer());
    if (
      (file.type === "image/png" &&
        bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") ||
      (file.type === "image/jpeg" &&
        bytes.subarray(0, 3).toString("hex") !== "ffd8ff")
    )
      throw new AppError("The image content does not match its file type.");
    const key = String(form.get("idempotencyKey") || "").slice(0, 100),
      id = key
        ? createHash("sha256").update(`${user.id}:${r.id}:${key}`).digest("hex")
        : randomUUID();
    return await transaction(async () => {
      if (await db().prepare("SELECT id FROM attachments WHERE id=?").get(id))
        return Response.json({ id, name: file.name });
      await db()
        .prepare("INSERT INTO attachments VALUES(?,?,?,?,?,?,?)")
        .run(
          id,
          r.id,
          file.name.slice(0, 200),
          file.type,
          bytes,
          user.id,
          new Date().toISOString(),
        );
      if (r.module === "staff") {
        const latest = (await record(r.id))!;
        await writeRecord({ ...latest, data: { ...latest.data, photoId: id } });
      }
      await audit(user.id, "Attachment added", r.module, r.id, {
        fileId: id,
        name: file.name,
      });
      return Response.json({ id, name: file.name });
    });
  } catch (e) {
    return errorResponse(e);
  }
}
