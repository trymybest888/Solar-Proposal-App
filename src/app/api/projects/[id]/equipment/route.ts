import { projectEquipmentSchema } from "@/features/projects/schemas";
import { updateProjectEquipment } from "@/features/projects/service";
import { jsonFail, jsonOk, readJsonBody, toApiError } from "@/lib/api";

export const dynamic = "force-dynamic";

/**
 * PUT /api/projects/[id]/equipment
 * body: { panelId, inverterId, inverterCount }
 * → บันทึกอุปกรณ์ที่เลือกและคำนวณผลใหม่ทันที (422 ถ้าอุปกรณ์/สเปกไม่พร้อม)
 */
export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = await readJsonBody(request);
    const input = projectEquipmentSchema.parse(body);

    return jsonOk(await updateProjectEquipment(id, input));
  } catch (error) {
    return jsonFail(toApiError(error));
  }
}
