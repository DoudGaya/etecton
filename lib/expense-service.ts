import { createHash } from "node:crypto";
import { z } from "zod";
import { AppError } from "./auth";
import { can, type ERPRecord, type User } from "./config";
import { db, record, transaction } from "./db";
import { create, visible } from "./engine";
import { MAX_EXPENSE_ITEMS } from "./expense-entry";

const batchSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  siteId: z.string().min(1, "Choose a site").max(500),
  idempotencyKey: z.uuid(),
  items: z
    .array(z.object({ id: z.uuid(), data: z.record(z.string(), z.unknown()) }))
    .min(1, "Add an expense")
    .max(MAX_EXPENSE_ITEMS),
});

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, v]) => [key, canonical(v)]),
    );
  return value;
}

/** All lines save together; retries cannot duplicate expenses or silently change a saved batch. */
export async function createExpenseBatch(
  user: User,
  input: unknown,
): Promise<ERPRecord[]> {
  if (!can(user, "expenses", "create"))
    throw new AppError("You do not have permission to record expenses.", 403);
  const parsed = batchSchema.safeParse(input);
  if (!parsed.success)
    throw new AppError(
      parsed.error.issues
        .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
        .slice(0, 3)
        .join(". "),
    );
  const batch = parsed.data;
  if (new Set(batch.items.map((item) => item.id)).size !== batch.items.length)
    throw new AppError("Each expense must have its own entry ID.");
  const digest = createHash("sha256")
    .update(
      JSON.stringify(
        canonical({
          date: batch.date,
          siteId: batch.siteId,
          items: batch.items,
        }),
      ),
    )
    .digest("hex");
  const prefix = `expense-batch:${batch.idempotencyKey}:`;
  const keys = batch.items.map((item) => `${prefix}${digest}:${item.id}`);
  return transaction(async () => {
    const previous = await db()
      .prepare(
        "SELECT key,recordId FROM idempotency WHERE userId=? AND key LIKE ?",
      )
      .all(user.id, prefix + "%");
    if (previous.length) {
      if (
        previous.length !== keys.length ||
        previous.some((row) => !keys.includes(String(row.key)))
      )
        throw new AppError(
          "These expenses were already saved. Refresh the expense list before making changes.",
          409,
        );
      const saved: ERPRecord[] = [];
      for (const key of keys) {
        const item = await record(
          String(previous.find((row) => row.key === key)!.recordId),
        );
        if (!item || item.module !== "expenses" || !visible(user, item))
          throw new AppError(
            "The saved expense is no longer available to this account.",
            403,
          );
        // Reuse the normal idempotent path so its permission and salary sanitization stay authoritative.
        saved.push(await create(user, "expenses", {}, item.siteId, key));
      }
      return saved;
    }
    const saved: ERPRecord[] = [];
    for (const [index, item] of batch.items.entries()) {
      try {
        saved.push(
          await create(
            user,
            "expenses",
            { ...item.data, date: batch.date },
            batch.siteId,
            keys[index],
          ),
        );
      } catch (error) {
        if (error instanceof AppError)
          throw new AppError(
            `Expense ${index + 1}: ${error.message}`,
            error.status,
          );
        throw error;
      }
    }
    return saved;
  });
}
