import { recalculateProjectById } from "@/features/projects/service";
import { jsonFail, jsonOk, toApiError } from "@/lib/api";

export const dynamic = "force-dynamic";

/**
 * POST /api/projects/[id]/recalculate — คำนวณผลใหม่ด้วย Setting/อุปกรณ์ล่าสุด
 * ตอบ 422 พร้อมเหตุผลถ้าข้อมูลยังไม่พร้อม (เช่น ยังไม่มีบิล หรือยังไม่ได้เลือกอุปกรณ์)
 */
export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    return jsonOk(await recalculateProjectById(id));
  } catch (error) {
    return jsonFail(toApiError(error));
  }
}
