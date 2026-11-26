import { z } from "zod";

/**
 * Zod schema ของ Project + บิลค่าไฟ
 * ใช้ร่วมกันระหว่างฟอร์ม (client) และ API (server)
 */

export const BILL_PERIOD_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

/** บิล 1 เดือน — ค่าติดลบถูกปฏิเสธทั้งฝั่ง client และ server */
export const projectBillSchema = z.object({
  period: z.string().trim().regex(BILL_PERIOD_REGEX, "เดือนต้องเป็นรูปแบบ YYYY-MM"),
  peakKwh: z
    .number()
    .finite("ต้องเป็นตัวเลข")
    .min(0, "หน่วย Peak ต้องไม่ติดลบ")
    .max(10_000_000, "หน่วย Peak สูงผิดปกติ"),
  offpeakKwh: z
    .number()
    .finite("ต้องเป็นตัวเลข")
    .min(0, "หน่วย Off-Peak ต้องไม่ติดลบ")
    .max(10_000_000, "หน่วย Off-Peak สูงผิดปกติ"),
  demandKw: z
    .number()
    .finite("ต้องเป็นตัวเลข")
    .min(0, "ค่า Demand ต้องไม่ติดลบ")
    .max(100_000, "ค่า Demand สูงผิดปกติ")
    .nullable()
    .optional(),
});

export type ProjectBillInput = z.infer<typeof projectBillSchema>;

const emptyToUndefined = (value: unknown) => (value === "" ? undefined : value);

export const projectInputSchema = z
  .object({
    name: z.string().trim().min(1, "ต้องระบุชื่อโครงการ").max(160),
    customerName: z.string().trim().min(1, "ต้องระบุชื่อลูกค้า").max(160),
    customerPhone: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .trim()
        .regex(
          /^[0-9+\-\s()]{6,20}$/,
          "เบอร์โทรศัพท์ไม่ถูกต้อง (ตัวเลข 6–20 ตัว อาจมี - หรือช่องว่าง)",
        )
        .optional(),
    ),
    customerEmail: z.preprocess(
      emptyToUndefined,
      z.email("อีเมลไม่ถูกต้อง").max(160).optional(),
    ),
    customerAddress: z.preprocess(emptyToUndefined, z.string().trim().max(500).optional()),
    siteAddress: z.preprocess(emptyToUndefined, z.string().trim().max(500).optional()),
    province: z.preprocess(emptyToUndefined, z.string().trim().max(80).optional()),
    notes: z.preprocess(emptyToUndefined, z.string().trim().max(1000).optional()),
    bills: z
      .array(projectBillSchema)
      .min(1, "ต้องมีบิลอย่างน้อย 1 เดือน")
      .max(24, "รองรับไม่เกิน 24 เดือน")
      .refine(
        (bills) => new Set(bills.map((bill) => bill.period)).size === bills.length,
        "มีเดือนที่ซ้ำกันในรายการบิล",
      ),
  })
  .refine((value) => value.bills.some((bill) => bill.peakKwh + bill.offpeakKwh > 0), {
    message: "บิลทุกเดือนมีหน่วยไฟเป็น 0 — กรุณากรอกข้อมูลการใช้ไฟ",
    path: ["bills"],
  });

export type ProjectInput = z.infer<typeof projectInputSchema>;

// ---------------------------------------------------------------------------
//  การเลือกอุปกรณ์ของโครงการ (หน้า /projects/[id])
// ---------------------------------------------------------------------------

export const projectEquipmentSchema = z.object({
  panelId: z.string().trim().min(1, "ต้องเลือกแผงโซลาร์"),
  inverterId: z.string().trim().min(1, "ต้องเลือกอินเวอร์เตอร์"),
  inverterCount: z
    .number()
    .int("จำนวนอินเวอร์เตอร์ต้องเป็นจำนวนเต็ม")
    .min(1, "ต้องมีอินเวอร์เตอร์อย่างน้อย 1 ตัว")
    .max(100, "จำนวนอินเวอร์เตอร์สูงผิดปกติ"),
});

export type ProjectEquipmentInput = z.infer<typeof projectEquipmentSchema>;
