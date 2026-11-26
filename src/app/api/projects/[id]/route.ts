import { projectInputSchema } from "@/features/projects/schemas";
import { deleteProject, getProject, updateProject } from "@/features/projects/service";
import { jsonFail, jsonOk, readJsonBody, toApiError } from "@/lib/api";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

/** GET /api/projects/[id] — รายละเอียดโครงการ + บิล + ผลคำนวณล่าสุด */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    return jsonOk(await getProject(id));
  } catch (error) {
    return jsonFail(toApiError(error));
  }
}

/** PUT /api/projects/[id] — แก้ไขข้อมูลลูกค้า/โครงการ และแทนที่บิลทั้งชุด */
export async function PUT(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const body = await readJsonBody(request);
    const input = projectInputSchema.parse(body);

    return jsonOk(await updateProject(id, input));
  } catch (error) {
    return jsonFail(toApiError(error));
  }
}

/** DELETE /api/projects/[id] — ลบโครงการ (บิลถูกลบตามด้วย Cascade) */
export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    await deleteProject(id);

    return jsonOk({ id });
  } catch (error) {
    return jsonFail(toApiError(error));
  }
}
