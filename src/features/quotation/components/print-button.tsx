"use client";

import { Printer } from "lucide-react";

import { Button } from "@/components/ui/button";

/**
 * ปุ่มพิมพ์/บันทึก PDF — เรียก window.print() ของเบราว์เซอร์
 * (ผู้ใช้เลือก "Save as PDF" ในหน้าต่างพิมพ์เพื่อบันทึกเป็นไฟล์)
 */
export function PrintButton() {
  return (
    <Button onClick={() => window.print()}>
      <Printer className="size-4" aria-hidden />
      พิมพ์ / บันทึกเป็น PDF
    </Button>
  );
}
