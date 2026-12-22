import { randomUUID } from "node:crypto";
import { AppError } from "./auth";
import { can, scopeAllows, type User } from "./config";
import { db, records, record, transaction, audit } from "./db";
import { create, mutate } from "./engine";
import { getOperations } from "./operations-store";
export async function recordAttendanceScan(
  user: User,
  token: string,
  type: "In" | "Out",
  now = new Date(),
) {
  if (!can(user, "attendance", "create"))
    throw new AppError("Attendance capture permission is required.", 403);
  return transaction(async () => {
    const row = await db()
      .prepare(
        "SELECT id FROM records WHERE module='staff' AND status='Approved' AND deleted=0 AND json_extract(data,'$.qrToken')=? AND json_extract(data,'$.revisionOf') IS NULL",
      )
      .get(token);
    const staff = row ? await record(String(row.id)) : null;
    if (
      !staff ||
      staff.data.qrActive === false ||
      staff.data.state !== "Active" ||
      !staff.siteId ||
      !scopeAllows(user, staff.siteId)
    )
      throw new AppError(
        "This ID is inactive or outside your site access.",
        403,
      );
    const date = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Africa/Lagos",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(now),
      time = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Africa/Lagos",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).format(now);
    if (
      await db()
        .prepare(
          "SELECT id FROM attendance_events WHERE staffId=? AND date=? AND type=?",
        )
        .get(staff.id, date, type)
    )
      throw new AppError(
        `This staff member has already checked ${type === "In" ? "in" : "out"} today.`,
        409,
      );
    const existing = (await records()).find(
      (r) =>
        r.module === "attendance" &&
        r.data.staffId === staff.id &&
        r.data.date === date &&
        !["Reversed", "Rejected"].includes(r.status),
    );
    const config = await getOperations();
    let saved;
    if (type === "In") {
      if (existing)
        throw new AppError(
          "Attendance already exists. Review the existing record.",
          409,
        );
      const minutes = (v: string) =>
        Number(v.slice(0, 2)) * 60 + Number(v.slice(3));
      const late = Math.max(
        0,
        minutes(time) -
          minutes(config.payroll.shiftStart) -
          config.payroll.graceMinutes,
      );
      saved = await create(
        user,
        "attendance",
        {
          date,
          staffId: staff.id,
          state: "Present",
          checkIn: time,
          hours: 0,
          overtime: 0,
          units: 0,
          notes: `QR check-in${late ? ` · ${late} minutes after grace period` : ""}`,
        },
        staff.siteId,
      );
    } else {
      if (!existing?.data.checkIn || existing.status !== "Draft")
        throw new AppError(
          "Check-in must exist in a draft attendance record before check-out.",
          409,
        );
      if (!can(user, "attendance", "edit"))
        throw new AppError("Attendance edit permission is required.", 403);
      const duration =
        (Number(time.slice(0, 2)) * 60 +
          Number(time.slice(3)) -
          Number(String(existing.data.checkIn).slice(0, 2)) * 60 -
          Number(String(existing.data.checkIn).slice(3))) /
        60;
      if (duration < 0)
        throw new AppError("Check-out cannot precede check-in.");
      saved = await mutate(user, existing.id, "update", {
        version: existing.version,
        data: {
          ...existing.data,
          checkOut: time,
          hours:
            Math.round(Math.min(duration, config.payroll.standardHours) * 100) /
            100,
          overtime:
            Math.round(
              Math.max(0, duration - config.payroll.standardHours) * 100,
            ) / 100,
        },
      });
    }
    await db()
      .prepare("INSERT INTO attendance_events VALUES(?,?,?,?,?,?,?)")
      .run(
        randomUUID(),
        staff.id,
        staff.siteId,
        date,
        type,
        user.id,
        now.toISOString(),
      );
    await audit(
      user.id,
      `QR check-${type.toLowerCase()}`,
      "attendance",
      saved.id,
      { staffId: staff.id, date, time },
    );
    return saved;
  });
}
