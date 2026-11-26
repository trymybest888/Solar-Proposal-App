import { resetSolarSettings } from "@/features/settings/service";
import { jsonFail, jsonOk, toApiError } from "@/lib/api";

export const dynamic = "force-dynamic";

/**
 * POST /api/settings/reset — คืนค่าเริ่มต้นของ 22 ค่าที่สูตรคำนวณใช้
 * (ไม่แตะข้อมูลบริษัท/ใบเสนอราคา)
 */
export async function POST() {
  try {
    return jsonOk(await resetSolarSettings());
  } catch (error) {
    return jsonFail(toApiError(error));
  }
}
