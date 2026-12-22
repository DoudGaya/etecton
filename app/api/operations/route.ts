import { z } from "zod";
import { requireUser, assertOrigin, errorResponse, AppError } from "@/lib/auth";
import { operationsSchema } from "@/lib/operations-config";
import { getOperations, saveOperations } from "@/lib/operations-store";
import { approved, type Data } from "@/lib/config";
import { records, db, transaction, audit, getUsers } from "@/lib/db";
export async function GET() {
  try {
    const user = await requireUser();
    const config = await getOperations();
    if (user.role !== "Admin")
      config.approvalPolicies = config.approvalPolicies.filter(
        (p) => !p.siteId || !user.sites.length || user.sites.includes(p.siteId),
      );
    const version = Number(
      (
        await db()
          .prepare("SELECT value FROM settings WHERE id='operations-version'")
          .get()
      )?.value || 0,
    );
    return Response.json(
      {
        config,
        version,
        emailConfigured:
          !!process.env.RESEND_API_KEY && !!process.env.NOTIFICATION_FROM,
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
export async function POST(request: Request) {
  try {
    assertOrigin(request);
    const user = await requireUser();
    if (user.role !== "Admin")
      throw new AppError("Administrator access is required.", 403);
    if (user.mustChangePassword)
      throw new AppError("Change your temporary password first.", 403);
    const body = await request.json();
    const reason = z.string().trim().min(8).max(1000).parse(body.reason),
      config = operationsSchema.parse(body.config);
    await transaction(async () => {
      const version = Number(
        (
          await db()
            .prepare("SELECT value FROM settings WHERE id='operations-version'")
            .get()
        )?.value || 0,
      );
      if (Number(body.version) !== version)
        throw new AppError(
          "Operations settings changed. Reload before saving.",
          409,
        );
      const before = await getOperations();
      const users = await getUsers();
      const all = await records();
      for (const p of config.approvalPolicies) {
        if (
          p.siteId &&
          !all.some((s) => s.module === "sites" && s.id === p.siteId)
        )
          throw new AppError("An approval route references an unknown site.");
        for (const step of p.steps)
          if (
            step.users.some((id) => !users.some((u) => u.id === id && u.active))
          )
            throw new AppError(
              "An approval route contains an inactive or unknown member.",
            );
      }
      if (
        ["Completed", "Archived"].includes(config.projectStatus) &&
        !["Completed", "Archived"].includes(before.projectStatus)
      ) {
        if (!config.closeout.length || config.closeout.some((c) => !c.done))
          throw new AppError("Complete every closeout checklist item first.");
        if (all.some((r) => r.status === "Submitted"))
          throw new AppError(
            "Resolve submitted records before closing the project.",
          );
        if (
          all.some(
            (r) =>
              r.status === "Approved" &&
              ["expenses", "payroll"].includes(r.module) &&
              !r.data.advanceId,
          )
        )
          throw new AppError(
            "Settle or reverse approved unpaid expenses and payroll first.",
          );
        for (const advance of all.filter(
          (r) => r.module === "advances" && r.status === "Paid",
        )) {
          const expenses = all
            .filter(
              (r) =>
                r.module === "expenses" &&
                approved(r) &&
                r.data.advanceId === advance.id,
            )
            .reduce((n, r) => n + Number(r.data.amount), 0);
          const repayments = all
            .filter((r) => r.module === "payroll" && r.status === "Paid")
            .flatMap((r) => (r.data.lines || []) as Data[])
            .flatMap((l) => (l.approvedAdjustments || []) as Data[])
            .filter((a) => a.advanceId === advance.id)
            .reduce((n, a) => n + Number(a.amount), 0);
          if (Number(advance.data.amount) - expenses - repayments > 0.009)
            throw new AppError(
              "Retire outstanding paid advances before closing the project.",
            );
        }
      }
      await saveOperations(config);
      await db()
        .prepare(
          "INSERT INTO settings(id,value) VALUES('operations-version',?) ON CONFLICT(id) DO UPDATE SET value=excluded.value",
        )
        .run(String(version + 1));
      await audit(user.id, "Operations configured", "settings", "operations", {
        before,
        after: config,
        reason,
      });
    });
    return Response.json({ ok: true });
  } catch (e) {
    if (e instanceof z.ZodError)
      return Response.json(
        {
          error: e.issues
            .map((i) => i.message)
            .slice(0, 3)
            .join(". "),
        },
        { status: 400 },
      );
    return errorResponse(e);
  }
}
