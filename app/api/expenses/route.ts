import { assertOrigin, requireUser, AppError, errorResponse } from "@/lib/auth";
import { createExpenseBatch } from "@/lib/expense-service";

export async function POST(request: Request) {
  try {
    assertOrigin(request);
    const user = await requireUser();
    if (user.mustChangePassword)
      throw new AppError("Change your temporary password first.", 403);
    const records = await createExpenseBatch(user, await request.json());
    return Response.json(
      { records },
      { status: 201, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
