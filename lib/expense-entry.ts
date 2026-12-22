export const MAX_EXPENSE_ITEMS = 50;

export function expenseCategory(value: unknown): string {
  return typeof value === "string" && value.trim()
    ? value.trim()
    : "Uncategorised";
}

/** Sum integer kobo so the preview never accumulates floating-point errors. */
export function expenseTotal(amounts: unknown[]): number {
  return (
    amounts.reduce<number>((total, amount) => {
      const value = Number(amount);
      return (
        total +
        (Number.isFinite(value) && value > 0 ? Math.round(value * 100) : 0)
      );
    }, 0) / 100
  );
}
