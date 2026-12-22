import { requireUser, assertOrigin, errorResponse, AppError } from "@/lib/auth";
import { create, getSnapshot } from "@/lib/engine";
import type { ModuleKey } from "@/lib/config";
export async function GET() {
  try {
    return Response.json(await getSnapshot(await requireUser()), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
export async function POST(request: Request) {
  try {
    assertOrigin(request);
    const user = await requireUser();
    if (user.mustChangePassword)
      throw new AppError("Change your temporary password first.", 403);
    const body = await request.json();
    return Response.json(
      await create(
        user,
        body.module as ModuleKey,
        body.data,
        body.siteId || null,
        body.idempotencyKey,
      ),
      { status: 201 },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
