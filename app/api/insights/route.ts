import { requireUser, errorResponse, AppError } from "@/lib/auth";
import { operationalInsights } from "@/lib/insights";
export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const user = await requireUser();
    if (
      params.get("from") &&
      params.get("to") &&
      params.get("from")! > params.get("to")!
    )
      throw new AppError("Choose a valid date range.");
    return Response.json(await operationalInsights(user, params), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
