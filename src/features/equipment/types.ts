/**
 * Type ที่ใช้ร่วมระหว่าง client และ server ของหน้า Equipment
 * (แยกไฟล์เพื่อให้ client import ได้โดยไม่ลาก Prisma เข้า bundle)
 */

export const EQUIPMENT_CATEGORIES = ["PANEL", "INVERTER"] as const;

export type EquipmentCategoryValue = (typeof EQUIPMENT_CATEGORIES)[number];

export const EQUIPMENT_CATEGORY_LABEL: Record<EquipmentCategoryValue, string> = {
  PANEL: "แผงโซลาร์",
  INVERTER: "อินเวอร์เตอร์",
};

export const EQUIPMENT_CATEGORY_UNIT: Record<EquipmentCategoryValue, string> = {
  PANEL: "Wp",
  INVERTER: "kW",
};

/** รายการอุปกรณ์ที่ API ส่งกลับ (แปลง Decimal → number แล้ว) */
export type EquipmentListItem = {
  id: string;
  code: string;
  category: EquipmentCategoryValue;
  brand: string;
  model: string;
  /** กำลังแผง (Wp) — เฉพาะ PANEL */
  wp: number | null;
  /** พื้นที่ต่อแผง (ตร.ม.) — เฉพาะ PANEL */
  areaM2: number | null;
  /** กำลัง AC (kW) — เฉพาะ INVERTER */
  kwAc: number | null;
  /** จำนวนเฟส — เฉพาะ INVERTER */
  phases: number | null;
  priceBaht: number;
  isDefault: boolean;
  isActive: boolean;
  datasheetUrl: string | null;
  note: string | null;
  updatedAt: string;
};

/** payload ที่ API รับตอนสร้าง/แก้ไข (validate ด้วย equipmentInputSchema) */
export type EquipmentPayload = {
  category: EquipmentCategoryValue;
  code: string;
  brand: string;
  model: string;
  wp?: number;
  areaM2?: number;
  kwAc?: number;
  phases?: 1 | 3;
  priceBaht: number;
  isDefault: boolean;
  isActive: boolean;
  datasheetUrl?: string;
  note?: string;
};
