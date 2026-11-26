import { firstFieldErrors, zodFieldErrors } from "@/lib/zod";
import type { ZodError } from "zod";

/**
 * Client-side helper สำหรับเรียก API ภายในแอป
 * - unwrap รูปแบบ { data } / { error } ให้อัตโนมัติ
 * - โยน ClientApiError พร้อม fieldErrors เพื่อให้ฟอร์มแสดงข้อความใต้ input ได้
 */

export class ClientApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly fieldErrors: Record<string, string[]> = {},
  ) {
    super(message);
    this.name = "ClientApiError";
  }

  /** ข้อความแรกของแต่ละ field (สำหรับแสดงใต้ input) */
  get fieldMessages(): Record<string, string> {
    return firstFieldErrors(this.fieldErrors);
  }
}

type ApiEnvelope<T> = { data?: T; error?: { message?: string; fieldErrors?: Record<string, string[]> } };

export async function apiRequest<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;

  try {
    response = await fetch(url, {
      ...init,
      cache: "no-store",
      headers: {
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...init?.headers,
      },
    });
  } catch {
    throw new ClientApiError("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่", 0);
  }

  const payload = (await response.json().catch(() => null)) as ApiEnvelope<T> | null;

  if (!response.ok) {
    throw new ClientApiError(
      payload?.error?.message ?? `คำขอไม่สำเร็จ (${response.status})`,
      response.status,
      payload?.error?.fieldErrors ?? {},
    );
  }

  return payload?.data as T;
}

/** แปลง ZodError ฝั่ง client ให้เป็น map ของ field → ข้อความ */
export function zodErrorsToFields(error: ZodError): Record<string, string> {
  return firstFieldErrors(zodFieldErrors(error));
}
