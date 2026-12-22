import { db } from "./db";
import {
  operationsSchema,
  defaultOperations,
  type OperationsConfig,
} from "./operations-config";
export async function getOperations(): Promise<OperationsConfig> {
  const row = await db()
    .prepare("SELECT value FROM settings WHERE id='operations'")
    .get();
  if (!row) return structuredClone(defaultOperations);
  return operationsSchema.parse({
    ...defaultOperations,
    ...JSON.parse(String(row.value)),
  });
}
export async function saveOperations(value: OperationsConfig) {
  await db()
    .prepare(
      "INSERT INTO settings(id,value) VALUES('operations',?) ON CONFLICT(id) DO UPDATE SET value=excluded.value",
    )
    .run(JSON.stringify(value));
}
