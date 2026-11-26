import { solarSettingsUpdateSchema } from "@/features/settings/schemas";
import { getSolarSettings, updateSolarSettings } from "@/features/settings/service";
import { jsonFail, jsonOk, readJsonBody, toApiError } from "@/lib/api";

export const dynamic = "force-dynamic";

/** GET /api/settings — 22 ค่าที่สูตรคำนวณใช้ (สร้างแถวด้วยค่า default ถ้ายังไม่มี) */
export async function GET() {
  try {
    return jsonOk(await getSolarSettings());
  } catch (error) {
    return jsonFail(toApiError(error));
  }
}

/** PUT /api/settings — อัปเดตเฉพาะ 22 ค่าของสูตร (validate ด้วย solarSettingsUpdateSchema) */
export async function PUT(request: Request) {
  try {
    const body = await readJsonBody(request);
    const input = solarSettingsUpdateSchema.parse(body);

    return jsonOk(await updateSolarSettings(input));
  } catch (error) {
    return jsonFail(toApiError(error));
  }
}
