import { z } from "zod";
import {
  randomUUID,
  randomBytes,
  createCipheriv,
  createDecipheriv,
  createHash,
} from "node:crypto";
import { TOTP, Secret } from "otpauth";
import QRCode from "qrcode";
import {
  db,
  getWorkspace,
  saveWorkspace,
  getUsers,
  audit,
  transaction,
  parseUser,
} from "@/lib/db";
import {
  createSession,
  logout,
  requireUser,
  verifyPassword,
  hashPassword,
  assertOrigin,
  errorResponse,
  rateLimit,
  AppError,
  tokenHash,
} from "@/lib/auth";
import { roles, moduleKeys, today, type Workspace } from "@/lib/config";
import { seedSample } from "@/lib/seed";
export const maxDuration = 60;
const passwordSchema = z
  .string()
  .min(12, "Use a password with at least 12 characters")
  .max(128);
const key = () =>
  createHash("sha256")
    .update(
      process.env.ENCRYPTION_KEY ||
        "local-development-key-change-before-deployment",
    )
    .digest();
function encrypt(value: string) {
  if (process.env.VERCEL && !process.env.ENCRYPTION_KEY)
    throw new AppError("Configure ENCRYPTION_KEY before enabling MFA.", 503);
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key(), iv);
  return [
    iv.toString("hex"),
    Buffer.concat([cipher.update(value, "utf8"), cipher.final()]).toString(
      "hex",
    ),
    cipher.getAuthTag().toString("hex"),
  ].join(":");
}
function decrypt(value: string) {
  const [iv, data, tag] = value.split(":");
  const cipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "hex"));
  cipher.setAuthTag(Buffer.from(tag, "hex"));
  return Buffer.concat([
    cipher.update(Buffer.from(data, "hex")),
    cipher.final(),
  ]).toString("utf8");
}
const totp = (secret: string, email: string) =>
  new TOTP({
    issuer: "E-Tecton",
    label: email,
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret: Secret.fromBase32(secret),
  });
const workspaceSchema = z
  .object({
    company: z.string().min(2).max(150),
    project: z.string().min(2).max(150),
    reference: z.string().min(1).max(60),
    client: z.string().max(150),
    location: z.string().max(200),
    budget: z.coerce.number().min(0).max(1e12),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    allowSelfApproval: z.boolean(),
    selfApprovalReason: z.string().max(500),
    requireMfa: z.boolean(),
    approvalThreshold: z.coerce.number().min(0),
    directorThreshold: z.coerce.number().min(0),
  })
  .refine((d) => d.startDate <= d.endDate, "End date must follow start date")
  .refine(
    (d) => !d.allowSelfApproval || d.selfApprovalReason.length >= 10,
    "Explain why self-approval is needed (at least 10 characters)",
  );
export async function POST(request: Request) {
  try {
    assertOrigin(request);
    const body = await request.json();
    const action = String(body.action);
    if (action === "setup") {
      await rateLimit("setup", 10);
      if (
        process.env.VERCEL &&
        (!process.env.BOOTSTRAP_TOKEN ||
          body.bootstrapToken !== process.env.BOOTSTRAP_TOKEN)
      )
        throw new AppError(
          "Enter the bootstrap token configured in Vercel.",
          403,
        );
      const data = z
        .object({
          name: z.string().min(2).max(100),
          email: z.email(),
          password: passwordSchema,
          company: z.string().min(2).max(150),
          project: z.string().min(2).max(150),
          sample: z.boolean(),
        })
        .parse(body);
      const id = randomUUID();
      await transaction(async () => {
        if (await getWorkspace())
          throw new AppError("The workspace is already configured.", 409);
        await db()
          .prepare(
            "INSERT INTO users(id,name,email,role,password) VALUES(?,?,?,?,?)",
          )
          .run(
            id,
            data.name,
            data.email.toLowerCase(),
            "Admin",
            hashPassword(data.password),
          );
        const d = today();
        const start = `${Number(d.slice(0, 4)) - 1}-01-01`,
          end = `${Number(d.slice(0, 4)) + 1}-12-31`;
        await saveWorkspace({
          company: data.company,
          project: data.project,
          reference: "ET-001",
          client: "",
          location: "Jigawa, Nigeria",
          budget: data.sample ? 250000000 : 0,
          startDate: start,
          endDate: end,
          currency: "NGN",
          timezone: "Africa/Lagos",
          allowSelfApproval: false,
          selfApprovalReason: "",
          requireMfa: false,
          approvalThreshold: 1000000,
          directorThreshold: 5000000,
        });
        if (data.sample) await seedSample();
        await audit(id, "Workspace initialized", "settings", "workspace", {
          sample: data.sample,
        });
      });
      await createSession(id);
      return Response.json({ ok: true });
    }
    if (action === "login") {
      const data = z
        .object({
          email: z.email(),
          password: z.string().max(128),
          code: z.string().optional(),
        })
        .parse(body);
      await rateLimit(`login:${data.email.toLowerCase()}`);
      const row = await db()
        .prepare("SELECT * FROM users WHERE email=? AND active=1")
        .get(data.email.toLowerCase());
      if (!row || !verifyPassword(data.password, String(row.password)))
        throw new AppError("The email or password is incorrect.", 401);
      if (row.mfaSecret) {
        if (!data.code) return Response.json({ mfaRequired: true });
        const recovery = await db()
          .prepare(
            "UPDATE recovery_codes SET used=1 WHERE userId=? AND hash=? AND used=0 RETURNING id",
          )
          .run(
            String(row.id),
            tokenHash(data.code.toUpperCase().replace(/[^A-Z0-9]/g, "")),
          );
        if (
          !recovery.rowsAffected &&
          totp(decrypt(String(row.mfaSecret)), String(row.email)).validate({
            token: data.code,
            window: 1,
          }) === null
        )
          throw new AppError("The authentication code is invalid.", 401);
      }
      await createSession(String(row.id));
      await audit(String(row.id), "Signed in", "auth", String(row.id), {});
      return Response.json({ ok: true });
    }
    if (action === "logout") {
      await logout();
      return Response.json({ ok: true });
    }
    const user = await requireUser();
    if (user.mustChangePassword && action !== "password")
      throw new AppError("Change your temporary password to continue.", 403);
    if (action === "password") {
      const p = passwordSchema.parse(body.password);
      const row = await db()
        .prepare("SELECT password FROM users WHERE id=?")
        .get(user.id);
      if (
        !verifyPassword(
          String(body.currentPassword || ""),
          String(row?.password),
        )
      )
        throw new AppError("Your current password is incorrect.");
      await db()
        .prepare("UPDATE users SET password=?,mustChangePassword=0 WHERE id=?")
        .run(hashPassword(p), user.id);
      await db().prepare("DELETE FROM sessions WHERE userId=?").run(user.id);
      await createSession(user.id);
      await audit(user.id, "Password changed", "auth", user.id, {});
      return Response.json({ ok: true });
    }
    if (action === "mfa-start") {
      const secret = new Secret({ size: 20 }).base32;
      await db()
        .prepare(
          "INSERT INTO settings(id,value) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value",
        )
        .run(
          `mfa:${user.id}`,
          JSON.stringify({
            secret: encrypt(secret),
            expires: Date.now() + 600000,
          }),
        );
      return Response.json({
        secret,
        qr: await QRCode.toDataURL(totp(secret, user.email).toString()),
      });
    }
    if (action === "mfa-confirm") {
      await rateLimit(`mfa:${user.id}`);
      const row = await db()
        .prepare("SELECT value FROM settings WHERE id=?")
        .get(`mfa:${user.id}`);
      if (!row) throw new AppError("Start enrollment first.");
      const value = JSON.parse(String(row.value));
      if (
        value.expires < Date.now() ||
        totp(decrypt(value.secret), user.email).validate({
          token: String(body.code),
          window: 1,
        }) === null
      )
        throw new AppError("The code is invalid or enrollment expired.");
      await db()
        .prepare("UPDATE users SET mfaSecret=? WHERE id=?")
        .run(value.secret, user.id);
      await db()
        .prepare("DELETE FROM settings WHERE id=?")
        .run(`mfa:${user.id}`);
      await audit(user.id, "MFA enabled", "auth", user.id, {});
      const recoveryCodes = Array.from({ length: 10 }, () =>
        randomBytes(6).toString("hex").toUpperCase(),
      );
      await transaction(async () => {
        await db()
          .prepare("DELETE FROM recovery_codes WHERE userId=?")
          .run(user.id);
        for (const value of recoveryCodes)
          await db()
            .prepare("INSERT INTO recovery_codes(id,userId,hash) VALUES(?,?,?)")
            .run(randomUUID(), user.id, tokenHash(value));
      });
      return Response.json({ ok: true, recoveryCodes });
    }
    if (action === "read-notifications") {
      await db()
        .prepare("UPDATE notifications SET read=1 WHERE userId=?")
        .run(user.id);
      return Response.json({ ok: true });
    }
    if (action === "notification-preferences") {
      const email = z.boolean().parse(body.email);
      await db()
        .prepare(
          "INSERT INTO settings(id,value) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value",
        )
        .run(`notifications:${user.id}`, JSON.stringify({ email }));
      await audit(
        user.id,
        "Notification preference updated",
        "notifications",
        user.id,
        { email },
      );
      return Response.json({ ok: true });
    }
    if (user.role !== "Admin")
      throw new AppError("Administrator access is required.", 403);
    if (action === "settings") {
      const parsed = workspaceSchema.parse(body.workspace);
      const old = (await getWorkspace())!;
      const ws: Workspace = {
        ...parsed,
        currency: "NGN",
        timezone: "Africa/Lagos",
      };
      await transaction(async () => {
        await saveWorkspace(ws);
        await audit(user.id, "Settings updated", "settings", "workspace", {
          before: old,
          after: ws,
        });
      });
      return Response.json({ ok: true });
    }
    if (action === "user-create") {
      const data = z
        .object({
          name: z.string().min(2).max(100),
          email: z.email(),
          role: z.enum(roles),
          sites: z.array(z.string()),
          approvalLimit: z.coerce.number().min(0).max(1e12),
        })
        .parse(body);
      const sites = await db()
        .prepare("SELECT id FROM records WHERE module='sites' AND deleted=0")
        .all();
      if (data.sites.some((id) => !sites.some((s) => s.id === id)))
        throw new AppError("Choose valid sites.");
      const password = randomBytes(15).toString("base64url"),
        id = randomUUID();
      if (
        await db()
          .prepare("SELECT id FROM users WHERE email=?")
          .get(data.email.toLowerCase())
      )
        throw new AppError("This email is already registered.");
      await db()
        .prepare(
          "INSERT INTO users(id,name,email,role,password,sites,approvalLimit,mustChangePassword) VALUES(?,?,?,?,?,?,?,1)",
        )
        .run(
          id,
          data.name,
          data.email.toLowerCase(),
          data.role,
          hashPassword(password),
          JSON.stringify(data.sites),
          data.approvalLimit,
        );
      await audit(user.id, "Member created", "users", id, {
        name: data.name,
        role: data.role,
        sites: data.sites,
      });
      return Response.json({ ok: true, temporaryPassword: password });
    }
    if (action === "user-update") {
      const data = z
        .object({
          id: z.string(),
          role: z.enum(roles),
          active: z.boolean(),
          sites: z.array(z.string()),
          approvalLimit: z.coerce.number().min(0).max(1e12),
          permissions: z
            .record(
              z.enum(moduleKeys),
              z.array(
                z.enum([
                  "view",
                  "create",
                  "edit",
                  "submit",
                  "approve",
                  "pay",
                  "export",
                  "delete",
                ]),
              ),
            )
            .optional(),
        })
        .parse(body);
      if (data.id === user.id && (data.role !== "Admin" || !data.active))
        throw new AppError("You cannot remove your own administrator access.");
      await transaction(async () => {
        const row = await db()
          .prepare("SELECT * FROM users WHERE id=?")
          .get(data.id);
        if (!row) throw new AppError("Member not found.", 404);
        await db()
          .prepare(
            "UPDATE users SET role=?,active=?,sites=?,approvalLimit=?,permissions=? WHERE id=?",
          )
          .run(
            data.role,
            data.active ? 1 : 0,
            JSON.stringify(data.sites),
            data.approvalLimit,
            JSON.stringify(data.permissions || {}),
            data.id,
          );
        await db().prepare("DELETE FROM sessions WHERE userId=?").run(data.id);
        await audit(user.id, "Member access updated", "users", data.id, {
          before: parseUser(row),
          after: data,
        });
      });
      return Response.json({ ok: true });
    }
    if (action === "user-reset") {
      const id = String(body.id);
      if (id === user.id) throw new AppError("Use your own password settings.");
      const password = randomBytes(15).toString("base64url");
      await db()
        .prepare("UPDATE users SET password=?,mustChangePassword=1 WHERE id=?")
        .run(hashPassword(password), id);
      await db().prepare("DELETE FROM sessions WHERE userId=?").run(id);
      await audit(user.id, "Temporary password issued", "users", id, {});
      return Response.json({ temporaryPassword: password });
    }
    if (action === "members") return Response.json(await getUsers());
    throw new AppError("Unknown action.");
  } catch (error) {
    if (error instanceof z.ZodError)
      return Response.json(
        {
          error: error.issues
            .map((i) => i.message)
            .slice(0, 3)
            .join(". "),
        },
        { status: 400 },
      );
    return errorResponse(error);
  }
}
