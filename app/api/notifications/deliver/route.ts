import { createHash } from "node:crypto";
import { db, audit } from "@/lib/db";
import { errorResponse, AppError } from "@/lib/auth";
import { sweepReminders } from "@/lib/reminders";
import { brand } from "@/lib/brand";
export const maxDuration = 60;
const escape = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
export async function GET(request: Request) {
  try {
    if (
      !process.env.CRON_SECRET ||
      request.headers.get("authorization") !==
        `Bearer ${process.env.CRON_SECRET}`
    )
      throw new AppError("Unauthorized.", 401);
    const reminders = await sweepReminders();
    if (!process.env.RESEND_API_KEY || !process.env.NOTIFICATION_FROM)
      return Response.json({
        status: "Email provider is not configured",
        delivered: 0,
        reminders,
      });
    const pending = await db()
      .prepare(
        "SELECT o.notificationId,o.userId,n.title,n.body,u.email FROM email_outbox o JOIN notifications n ON n.id=o.notificationId JOIN users u ON u.id=o.userId WHERE o.status='pending' AND o.attempts<5 AND u.active=1 LIMIT 100",
      )
      .all();
    const recipients = [...new Set(pending.map((r) => String(r.userId)))];
    let delivered = 0;
    for (const userId of recipients) {
      const prefs = await db()
        .prepare("SELECT value FROM settings WHERE id=?")
        .get(`notifications:${userId}`);
      const rows = pending.filter((r) => r.userId === userId);
      if (!prefs || !JSON.parse(String(prefs.value)).email) {
        for (const row of rows)
          await db()
            .prepare(
              "UPDATE email_outbox SET status='skipped' WHERE notificationId=?",
            )
            .run(row.notificationId);
        continue;
      }
      const idempotency = createHash("sha256")
        .update(
          rows
            .map((r) => r.notificationId)
            .sort()
            .join(":"),
        )
        .digest("hex");
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotency,
        },
        body: JSON.stringify({
          from: process.env.NOTIFICATION_FROM,
          to: [String(rows[0].email)],
          subject: "E-Tecton · Your workspace updates",
          html: `<div style="background:#fff;padding:16px"><img src="${escape(new URL(brand.logo, process.env.APP_URL || new URL(request.url).origin).href)}" alt="E-Tecton Apex Ltd" width="180" height="60" /></div><h2>Your project updates</h2>${rows.map((row) => `<p><strong>${escape(String(row.title))}</strong><br/>${escape(String(row.body))}</p>`).join("")}<p>Sign in to your E-Tecton workspace to review the details.</p>`,
        }),
        signal: AbortSignal.timeout(10000),
      });
      for (const row of rows)
        await db()
          .prepare(
            "UPDATE email_outbox SET status=?,attempts=attempts+1 WHERE notificationId=?",
          )
          .run(response.ok ? "sent" : "pending", row.notificationId);
      if (response.ok) delivered += rows.length;
    }
    await audit("system", "Email digest delivery", "notifications", "outbox", {
      delivered,
    });
    return Response.json({ delivered, reminders });
  } catch (e) {
    return errorResponse(e);
  }
}
