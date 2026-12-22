import { requireUser, errorResponse } from "@/lib/auth";
import { renderExport } from "@/lib/export-renderer";
export async function GET(request: Request) {
  try {
    return await renderExport(
      await requireUser(),
      new URL(request.url).searchParams,
      process.env.APP_URL || new URL(request.url).origin,
    );
  } catch (e) {
    return errorResponse(e);
  }
}
