import { equipmentInputSchema } from "@/features/equipment/schemas";
import { createEquipment, listEquipment } from "@/features/equipment/service";
import { EQUIPMENT_CATEGORIES, type EquipmentCategoryValue } from "@/features/equipment/types";
import { ApiError, jsonFail, jsonOk, readJsonBody, toApiError } from "@/lib/api";

/** อ่าน/เขียนฐานข้อมูลทุกครั้ง — ห้าม prerender */
export const dynamic = "force-dynamic";

/**
 * GET /api/equipment
 *   ?category=PANEL|INVERTER   กรองตามชนิด
 *   ?q=คำค้น                 ค้นหาจาก code / brand / model
 *   ?includeInactive=true     รวมรายการที่ปิดใช้งาน
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const categoryParam = searchParams.get("category");

    if (categoryParam && !EQUIPMENT_CATEGORIES.includes(categoryParam as EquipmentCategoryValue)) {
      throw new ApiError(400, "category ต้องเป็น PANEL หรือ INVERTER", "INVALID_CATEGORY");
    }

    const items = await listEquipment({
      category: (categoryParam as EquipmentCategoryValue | null) ?? undefined,
      includeInactive: searchParams.get("includeInactive") === "true",
      search: searchParams.get("q") ?? undefined,
    });

    return jsonOk(items);
  } catch (error) {
    return jsonFail(toApiError(error));
  }
}

/** POST /api/equipment — สร้างอุปกรณ์ใหม่ (validate ด้วย equipmentInputSchema) */
export async function POST(request: Request) {
  try {
    const body = await readJsonBody(request);
    const input = equipmentInputSchema.parse(body);
    const created = await createEquipment(input);

    return jsonOk(created, 201);
  } catch (error) {
    return jsonFail(toApiError(error));
  }
}
