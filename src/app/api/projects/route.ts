import { createProject, listProjects } from "@/features/projects/service";
import { projectInputSchema } from "@/features/projects/schemas";
import { PROJECT_STATUSES, type ProjectStatusValue } from "@/features/projects/types";
import { ApiError, jsonFail, jsonOk, readJsonBody, toApiError } from "@/lib/api";

export const dynamic = "force-dynamic";

/**
 * GET /api/projects
 *   ?q=คำค้น (code/name/customerName)  ?status=CALCULATED
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get("status");

    if (statusParam && !PROJECT_STATUSES.includes(statusParam as ProjectStatusValue)) {
      throw new ApiError(400, "status ไม่ถูกต้อง", "INVALID_STATUS");
    }

    const items = await listProjects({
      search: searchParams.get("q") ?? undefined,
      status: (statusParam as ProjectStatusValue | null) ?? undefined,
    });

    return jsonOk(items);
  } catch (error) {
    return jsonFail(toApiError(error));
  }
}

/**
 * POST /api/projects
 * body: { name, customerName, customerPhone?, bills: [{ period, peakKwh, offpeakKwh, demandKw? }] }
 * → สร้างโครงการ + บิลทั้งชุด แล้วคำนวณผลให้อัตโนมัติ (ถ้าข้อมูลอุปกรณ์พร้อม)
 */
export async function POST(request: Request) {
  try {
    const body = await readJsonBody(request);
    const input = projectInputSchema.parse(body);
    const created = await createProject(input);

    return jsonOk(created, 201);
  } catch (error) {
    return jsonFail(toApiError(error));
  }
}
