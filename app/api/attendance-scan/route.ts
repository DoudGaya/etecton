import { z } from "zod";
import {
  requireUser,
  assertOrigin,
  errorResponse,
  AppError,
  rateLimit,
} from "@/lib/auth";
import { recordAttendanceScan } from "@/lib/attendance-scan";
export async function POST(request: Request) {
  try {
    assertOrigin(request);
    const user = await requireUser();
    if (user.mustChangePassword)
      throw new AppError("Change your temporary password first.", 403);
    await rateLimit(`scan:${user.id}`, 150);
    const data = z
      .object({
        token: z.string().regex(/^[a-f0-9]{48}$/),
        type: z.enum(["In", "Out"]),
      })
      .parse(await request.json());
    return Response.json(
      await recordAttendanceScan(user, data.token, data.type),
    );
  } catch (e) {
    if (e instanceof z.ZodError)
      return Response.json(
        { error: "Invalid staff QR code." },
        { status: 400 },
      );
    return errorResponse(e);
  }
}
