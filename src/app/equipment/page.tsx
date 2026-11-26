import type { Metadata } from "next";

import { PageHeader } from "@/components/ui/page-header";
import { EquipmentManager } from "@/features/equipment/components/equipment-manager";

export const metadata: Metadata = { title: "อุปกรณ์" };

export default function EquipmentPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-5 py-8">
      <PageHeader
        title="อุปกรณ์ (แผงโซลาร์ / อินเวอร์เตอร์)"
        description="จัดการรายการอุปกรณ์ที่ใช้เลือกในโครงการ — เพิ่ม/แก้ไข/ลบ พร้อมตรวจสอบราคาและสเปกก่อนบันทึก"
      />
      <EquipmentManager />
    </div>
  );
}
