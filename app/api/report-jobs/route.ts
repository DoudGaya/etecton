import { after } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { requireUser, assertOrigin, errorResponse, AppError } from "@/lib/auth";
import { db } from "@/lib/db";
import { can, moduleKeys } from "@/lib/config";
import {
  accessFingerprint,
  runReportJob,
  assertReportAccess,
} from "@/lib/report-jobs";
export const maxDuration = 60;
export async function POST(request: Request) {
  try {
    assertOrigin(request);
    const user = await requireUser();
    if (user.mustChangePassword)
      throw new AppError("Change your temporary password first.", 403);
    const filters = z
      .object({
        module: z.enum([...moduleKeys, "progress"]),
        format: z.enum(["csv", "xlsx", "pdf"]),
        site: z.string().default("all"),
        from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      })
      .parse(await request.json());
    if (
      !can(
        user,
        filters.module === "progress" ? "boq" : filters.module,
        "export",
      )
    )
      throw new AppError("Export permission required.", 403);
    if (filters.from > filters.to)
      throw new AppError("Choose a valid date range.");
    const queued = Number(
      (
        await db()
          .prepare(
            "SELECT COUNT(*) AS n FROM report_jobs WHERE userId=? AND status IN ('Queued','Running')",
          )
          .get(user.id)
      )?.n || 0,
    );
    if (queued >= 3)
      throw new AppError(
        "Three reports are already queued or running. Wait for them to finish.",
        429,
      );
    const id = randomUUID();
    await db()
      .prepare(
        "INSERT INTO report_jobs(id,userId,filters,status,createdAt) VALUES(?,?,?,'Queued',?)",
      )
      .run(
        id,
        user.id,
        JSON.stringify({ ...filters, _access: accessFingerprint(user) }),
        new Date().toISOString(),
      );
    after(() => runReportJob(id));
    return Response.json({ id, status: "Queued" }, { status: 202 });
  } catch (e) {
    if (e instanceof z.ZodError)
      return Response.json(
        { error: "Choose valid report filters." },
        { status: 400 },
      );
    return errorResponse(e);
  }
}
export async function GET(request: Request) {
  try {
    const user = await requireUser(),
      params = new URL(request.url).searchParams,
      id = params.get("id");
    await db()
      .prepare(
        "UPDATE report_jobs SET status='Queued' WHERE userId=? AND status='Running' AND finishedAt<?",
      )
      .run(user.id, new Date(Date.now() - 120000).toISOString());
    const pending = await db()
      .prepare(
        "SELECT id FROM report_jobs WHERE userId=? AND status='Queued' LIMIT 1",
      )
      .get(user.id);
    if (pending) after(() => runReportJob(String(pending.id)));
    if (id) {
      const job = await db()
        .prepare("SELECT * FROM report_jobs WHERE id=? AND userId=?")
        .get(id, user.id);
      if (!job) throw new AppError("Report not found.", 404);
      const filters = JSON.parse(String(job.filters));
      assertReportAccess(user, filters);
      if (params.get("download") === "true") {
        if (job.status !== "Ready")
          throw new AppError("The report is not ready yet.", 409);
        const bytes = new Uint8Array(job.content as ArrayBuffer);
        const stream = new ReadableStream({
          start(controller) {
            for (let i = 0; i < bytes.length; i += 65536)
              controller.enqueue(bytes.slice(i, i + 65536));
            controller.close();
          },
        });
        return new Response(stream, {
          headers: {
            "Content-Type": String(job.mime),
            "Content-Disposition": `attachment; filename="${job.name}"`,
            "Cache-Control": "private, no-store",
          },
        });
      }
      return Response.json({
        id: job.id,
        status: job.status,
        error: job.error,
        createdAt: job.createdAt,
        finishedAt: job.finishedAt,
      });
    }
    return Response.json(
      await db()
        .prepare(
          "SELECT id,filters,status,name,error,createdAt,finishedAt FROM report_jobs WHERE userId=? ORDER BY createdAt DESC LIMIT 25",
        )
        .all(user.id),
    );
  } catch (e) {
    return errorResponse(e);
  }
}
