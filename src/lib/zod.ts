import type { ZodError } from "zod";

/**
 * แปลง ZodError เป็น map ของ field → ข้อความ (ใช้ได้ทั้ง client และ server)
 * ใช้ข้อความแรกของแต่ละ field เพื่อให้แสดงใต้ input ได้ทันที
 */
export function zodFieldErrors(error: ZodError): Record<string, string[]> {
  const result: Record<string, string[]> = {};

  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "root";
    const messages = result[key] ?? [];
    if (!messages.includes(issue.message)) messages.push(issue.message);
    result[key] = messages;
  }

  return result;
}

/** ยุบ map ของ field → string[] ให้เหลือข้อความแรก (สำหรับแสดงผลในฟอร์ม) */
export function firstFieldErrors(
  fieldErrors?: Record<string, string[]> | null,
): Record<string, string> {
  const result: Record<string, string> = {};
  if (!fieldErrors) return result;

  for (const [key, messages] of Object.entries(fieldErrors)) {
    const first = messages?.[0];
    if (first) result[key] = first;
  }

  return result;
}
