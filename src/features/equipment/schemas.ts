import { z } from "zod";

/**
 * Zod schemas ของ Equipment
 *
 * ทำไมต้องมี validation ที่ชั้นนี้:
 * - DB (SQLite) บังคับ "ฟิลด์ไหนจำเป็นต่อชนิดอุปกรณ์" ไม่ได้ เพราะตารางเดียวมีทั้ง
 *   แผง (wp, areaM2) และอินเวอร์เตอร์ (kwAc, phases) → ใช้ discriminated union แทน
 * - ใช้ซ้ำทั้งตอน seed (อ่าน equipment.json) และตอน CRUD จาก UI/API
 */

/** ฟิลด์ที่ใช้ร่วมกันทั้งสองชนิด */
const baseFields = {
  code: z
    .string()
    .trim()
    .min(1, "ต้องระบุรหัสอุปกรณ์")
    .max(32, "รหัสอุปกรณ์ยาวเกิน 32 ตัวอักษร")
    .regex(/^[A-Za-z0-9._-]+$/, "รหัสอุปกรณ์ใช้ได้เฉพาะ a-z A-Z 0-9 . _ -"),
  brand: z.string().trim().min(1, "ต้องระบุยี่ห้อ").max(80),
  model: z.string().trim().min(1, "ต้องระบุรุ่น").max(80),
  priceBaht: z.number().finite().nonnegative("ราคาต้องไม่ติดลบ"),
  isDefault: z.boolean().default(false),
  isActive: z.boolean().default(true),
  datasheetUrl: z.url("ลิงก์ datasheet ไม่ถูกต้อง").optional().or(z.literal("")),
  note: z.string().trim().max(500).optional(),
};

export const panelInputSchema = z.object({
  ...baseFields,
  category: z.literal("PANEL"),
  wp: z.number().int().positive("กำลังแผงต้องมากกว่า 0 Wp").max(2000),
  areaM2: z.number().positive("พื้นที่แผงต้องมากกว่า 0 ตร.ม.").max(10),
  kwAc: z.never().optional(),
  phases: z.never().optional(),
});

export const inverterInputSchema = z.object({
  ...baseFields,
  category: z.literal("INVERTER"),
  kwAc: z.number().positive("กำลังอินเวอร์เตอร์ต้องมากกว่า 0 kW").max(5000),
  phases: z.union([z.literal(1), z.literal(3)]).default(3),
  wp: z.never().optional(),
  areaM2: z.never().optional(),
});

/** ใช้กับฟอร์ม/API ตอนสร้าง-แก้ไขอุปกรณ์ */
export const equipmentInputSchema = z.discriminatedUnion("category", [
  panelInputSchema,
  inverterInputSchema,
]);

export type EquipmentInput = z.infer<typeof equipmentInputSchema>;

// ---------------------------------------------------------------------------
//  Schema ของไฟล์ seed: prisma/seed-data/equipment.json
//  (รูปแบบ snake_case ตามไฟล์ต้นฉบับที่ฝ่ายขายได้รับจาก supplier)
// ---------------------------------------------------------------------------

const seedId = z.string().trim().min(1);

export const panelSeedSchema = z.object({
  id: seedId,
  brand: z.string().trim().min(1),
  model: z.string().trim().min(1),
  wp: z.number().int().positive(),
  area_m2: z.number().positive(),
  price_baht: z.number().nonnegative(),
  default: z.boolean().optional(),
});

export const inverterSeedSchema = z.object({
  id: seedId,
  brand: z.string().trim().min(1),
  model: z.string().trim().min(1),
  kw_ac: z.number().positive(),
  phases: z.union([z.literal(1), z.literal(3)]).optional(),
  price_baht: z.number().nonnegative(),
  default: z.boolean().optional(),
});

const uniqueIds = (items: { id: string }[]) => new Set(items.map((i) => i.id)).size === items.length;

export const equipmentCatalogSchema = z.object({
  _note: z.string().optional(),
  panels: z
    .array(panelSeedSchema)
    .min(1, "ต้องมีแผงอย่างน้อย 1 รายการ")
    .refine(uniqueIds, "มี id ของแผงซ้ำกันในไฟล์"),
  inverters: z
    .array(inverterSeedSchema)
    .min(1, "ต้องมีอินเวอร์เตอร์อย่างน้อย 1 รายการ")
    .refine(uniqueIds, "มี id ของอินเวอร์เตอร์ซ้ำกันในไฟล์"),
});

export type EquipmentCatalog = z.infer<typeof equipmentCatalogSchema>;

/** แถวข้อมูลที่พร้อมเขียนลงตาราง Equipment (ใช้ทั้งใน seed และ import) */
export type EquipmentRow = {
  code: string;
  category: "PANEL" | "INVERTER";
  brand: string;
  model: string;
  wp: number | null;
  areaM2: number | null;
  kwAc: number | null;
  phases: number | null;
  priceBaht: number;
  isDefault: boolean;
  isActive: boolean;
};

export function catalogToEquipmentRows(catalog: EquipmentCatalog): EquipmentRow[] {
  const panels: EquipmentRow[] = catalog.panels.map((p) => ({
    code: p.id,
    category: "PANEL",
    brand: p.brand,
    model: p.model,
    wp: p.wp,
    areaM2: p.area_m2,
    kwAc: null,
    phases: null,
    priceBaht: p.price_baht,
    isDefault: p.default ?? false,
    isActive: true,
  }));

  const inverters: EquipmentRow[] = catalog.inverters.map((i) => ({
    code: i.id,
    category: "INVERTER",
    brand: i.brand,
    model: i.model,
    wp: null,
    areaM2: null,
    kwAc: i.kw_ac,
    phases: i.phases ?? 3,
    priceBaht: i.price_baht,
    isDefault: i.default ?? false,
    isActive: true,
  }));

  return [...panels, ...inverters];
}
