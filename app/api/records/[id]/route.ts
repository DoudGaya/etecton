import { requireUser, assertOrigin, errorResponse, AppError } from "@/lib/auth";
import { mutate, visible, sanitize } from "@/lib/engine";
import { record } from "@/lib/db";
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireUser(),
      { id } = await context.params,
      r = await record(id);
    if (!r || !visible(user, r)) throw new AppError("Record not found.", 404);
    return Response.json(sanitize(user, r), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertOrigin(request);
    const user = await requireUser();
    if (user.mustChangePassword)
      throw new AppError("Change your temporary password first.", 403);
    const { id } = await context.params;
    const body = await request.json();
    return Response.json(await mutate(user, id, body.action, body));
  } catch (e) {
    return errorResponse(e);
  }
}
