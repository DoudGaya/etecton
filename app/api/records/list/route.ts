import { ZodError } from "zod";
import { requireUser, errorResponse } from "@/lib/auth";
import { listRecords } from "@/lib/queries";
export async function GET(request: Request) {
  try {
    return Response.json(
      await listRecords(await requireUser(), new URL(request.url).searchParams),
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    if (e instanceof ZodError)
      return Response.json({ error: "Invalid list filters." }, { status: 400 });
    return errorResponse(e);
  }
}
