import { NextResponse } from "next/server";
import { ZodError } from "zod";

import { zodFieldErrors } from "@/lib/zod";

/**
 * Helper ของ API Routes
 *
 * รูปแบบ response ที่ใช้ทั้งระบบ:
 *   สำเร็จ → { data: ... }
 *   ผิดพลาด → { error: { code, message, fieldErrors? } }
 */

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code = "BAD_REQUEST",
    readonly fieldErrors?: Record<string, string[]>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function jsonOk<T>(data: T, status = 200): NextResponse {
  return NextResponse.json({ data }, { status });
}

export function jsonFail(error: ApiError): NextResponse {
  return NextResponse.json(
    {
      error: {
        code: error.code,
        message: error.message,
        ...(error.fieldErrors ? { fieldErrors: error.fieldErrors } : {}),
      },
    },
    { status: error.status },
  );
}

/** อ่าน JSON body — โยน ApiError 400 ถ้า body ไม่ใช่ JSON */
export async function readJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new ApiError(400, "รูปแบบ JSON ของ request ไม่ถูกต้อง", "INVALID_JSON");
  }
}

type PrismaLikeError = { code: string; meta?: unknown };

function isPrismaKnownError(error: unknown): error is PrismaLikeError {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof (error as { code?: unknown }).code === "string"
  );
}

/** แปลง error ทุกชนิดให้เป็น ApiError (ไม่ให้ stack หลุดออกไปฝั่ง client) */
export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;

  if (error instanceof ZodError) {
    return new ApiError(422, "ข้อมูลไม่ผ่านการตรวจสอบ", "VALIDATION_ERROR", zodFieldErrors(error));
  }

  if (isPrismaKnownError(error)) {
    switch (error.code) {
      case "P2002":
        return new ApiError(409, "ข้อมูลซ้ำกับรายการที่มีอยู่แล้ว", "DUPLICATE");
      case "P2025":
        return new ApiError(404, "ไม่พบข้อมูลที่ต้องการ", "NOT_FOUND");
      case "P2003":
        return new ApiError(409, "ข้อมูลถูกอ้างอิงโดยรายการอื่นอยู่", "FOREIGN_KEY");
      default:
        break;
    }
  }

  console.error("[api] unexpected error:", error);
  return new ApiError(500, "เกิดข้อผิดพลาดภายในระบบ", "INTERNAL_ERROR");
}
