import QRCode from "qrcode";
import { requireUser, errorResponse, AppError } from "@/lib/auth";
import { record, audit } from "@/lib/db";
import { visible } from "@/lib/engine";
import { can } from "@/lib/config";
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const r = await record(id);
    if (
      !r ||
      r.module !== "staff" ||
      r.status !== "Approved" ||
      !!r.data.revisionOf ||
      !visible(user, r) ||
      !can(user, "staff", "export")
    )
      throw new AppError("Staff ID not found.", 404);
    const url = `${process.env.APP_URL || new URL(request.url).origin}/verify/${r.data.qrToken}`;
    await audit(user.id, "Staff ID printed", "staff", id, {});
    return new Response(
      await QRCode.toString(url, { type: "svg", margin: 1, width: 160 }),
      {
        headers: {
          "Content-Type": "image/svg+xml",
          "Cache-Control": "private, no-store",
        },
      },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
