import { io } from "next/cache";
import { cookies } from "next/headers";
import {
  randomBytes,
  scryptSync,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { db, parseUser } from "./db";
import type { User } from "./config";
export class AppError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}
export function verifyPassword(password: string, hash: string) {
  const [salt, key] = hash.split(":");
  if (!salt || !key) return false;
  const supplied = scryptSync(password, salt, 64);
  const expected = Buffer.from(key, "hex");
  return (
    supplied.length === expected.length && timingSafeEqual(supplied, expected)
  );
}
export const tokenHash = (token: string) =>
  createHash("sha256").update(token).digest("hex");
export async function currentUser(): Promise<User | null> {
  await io();
  const token = (await cookies()).get("etecton_session")?.value;
  if (!token) return null;
  const row = await db()
    .prepare(
      "SELECT u.* FROM sessions s JOIN users u ON u.id=s.userId WHERE s.token=? AND s.expires>? AND u.active=1",
    )
    .get(tokenHash(token), Date.now());
  return row ? parseUser(row) : null;
}
export async function requireUser() {
  const user = await currentUser();
  if (!user)
    throw new AppError("Your session has expired. Please sign in.", 401);
  return user;
}
export async function createSession(userId: string) {
  const token = randomBytes(32).toString("hex");
  await db().prepare("DELETE FROM sessions WHERE expires<?").run(Date.now());
  await db()
    .prepare("INSERT INTO sessions VALUES(?,?,?)")
    .run(tokenHash(token), userId, Date.now() + 1000 * 60 * 60 * 12);
  (await cookies()).set("etecton_session", token, {
    httpOnly: true,
    secure:
      process.env.NODE_ENV === "production" &&
      process.env.COOKIE_SECURE !== "false",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 12,
  });
}
export async function logout() {
  const store = await cookies();
  const token = store.get("etecton_session")?.value;
  if (token)
    await db()
      .prepare("DELETE FROM sessions WHERE token=?")
      .run(tokenHash(token));
  store.delete("etecton_session");
}
export async function rateLimit(key: string, max = 8) {
  const now = Date.now();
  const result = await db()
    .prepare(
      "INSERT INTO attempts VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN reset<? THEN 1 ELSE count+1 END,reset=CASE WHEN reset<? THEN excluded.reset ELSE reset END RETURNING count",
    )
    .run(key, now + 900000, now, now);
  if (Number(result.rows[0]?.count) > max)
    throw new AppError("Too many attempts. Try again in 15 minutes.", 429);
}
export function assertOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const requestUrl = new URL(request.url);
  const allowed = new Set<string>([requestUrl.origin]);
  if (process.env.APP_URL) allowed.add(new URL(process.env.APP_URL).origin);
  const host =
    request.headers.get("x-forwarded-host") || request.headers.get("host");
  if (host) {
    const proto =
      request.headers.get("x-forwarded-proto")?.split(",")[0].trim() ||
      requestUrl.protocol.replace(":", "");
    try {
      allowed.add(new URL(`${proto}://${host.split(",")[0].trim()}`).origin);
    } catch {}
  }
  if (origin && !allowed.has(origin))
    throw new AppError("Request origin is not allowed.", 403);
  if (!origin && request.headers.get("sec-fetch-site") === "cross-site")
    throw new AppError("Cross-site request blocked.", 403);
}
export function errorResponse(error: unknown) {
  if (error instanceof AppError)
    return Response.json({ error: error.message }, { status: error.status });
  console.error(
    "ERP request failed",
    error instanceof Error ? error.message : "Unknown error",
  );
  return Response.json(
    { error: "The request could not be completed. Please try again." },
    { status: 500 },
  );
}
