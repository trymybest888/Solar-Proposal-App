import { equipmentInputSchema } from "@/features/equipment/schemas";
import { deleteEquipment, updateEquipment } from "@/features/equipment/service";
import { jsonFail, jsonOk, readJsonBody, toApiError } from "@/lib/api";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

/** PUT /api/equipment/[id] — แก้ไขอุปกรณ์ (ส่งข้อมูลครบชุดเหมือนตอนสร้าง) */
export async function PUT(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const body = await readJsonBody(request);
    const input = equipmentInputSchema.parse(body);
    const updated = await updateEquipment(id, input);

    return jsonOk(updated);
  } catch (error) {
    return jsonFail(toApiError(error));
  }
}

/** DELETE /api/equipment/[id] — ลบอุปกรณ์ (409 ถ้าถูกใช้ในโครงการ) */
export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    await deleteEquipment(id);

    return jsonOk({ id });
  } catch (error) {
    return jsonFail(toApiError(error));
  }
}
