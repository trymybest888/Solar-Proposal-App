import { z } from "zod";

/**
 * Zod schema ของ Setting
 *
 * แบ่งเป็น 2 ชุด:
 *  - `solarSettingsUpdateSchema`  ← 22 ค่าที่หน้า /settings แก้ไข (เฉพาะที่สูตรคำนวณใช้)
 *  - `settingsUpdateSchema`       ← ค่าทั้งหมด 46 ตัว (สำหรับหน้าตั้งค่าเต็มในอนาคต)
 *
 * ทั้งสองชุดใช้ตัวตรวจ (field validators) ชุดเดียวกัน จึงไม่เพี้ยนจากกัน
 */

const percent = (label: string, max = 100) =>
  z.number().finite().min(0, `${label} ต้องไม่ติดลบ`).max(max, `${label} ต้องไม่เกิน ${max}%`);

/** สัดส่วน 0–1 (ไม่ใช่เปอร์เซ็นต์) */
const ratio = (label: string) =>
  z.number().finite().min(0, `${label} ต้องอยู่ระหว่าง 0-1`).max(1, `${label} ต้องอยู่ระหว่าง 0-1`);

const money = (label: string, max = 100) =>
  z.number().finite().min(0, `${label} ต้องไม่ติดลบ`).max(max, `${label} ดูสูงผิดปกติ`);

const years = (label: string, min: number, max: number) =>
  z.number().int(`${label} ต้องเป็นจำนวนเต็มปี`).min(min, `${label} ต้องไม่น้อยกว่า ${min} ปี`).max(max);

const days = (label: string) =>
  z
    .number()
    .int(`${label} ต้องเป็นจำนวนเต็มวัน`)
    .min(1, `${label} ต้องมีอย่างน้อย 1 วัน`)
    .max(366, `${label} ต้องไม่เกิน 366 วัน`);

// ---------------------------------------------------------------------------
//  ฟิลด์ของสูตรคำนวณ (22 ตัว) — ใช้ร่วมกันทั้งสอง schema
// ---------------------------------------------------------------------------

const calculatorFields = {
  // ── การผลิตไฟฟ้า ──────────────────────────────────────────────────────
  peakSunHours: z
    .number()
    .finite()
    .min(2, "Peak Sun Hours ของไทยต่ำสุดประมาณ 2 ชม./วัน")
    .max(7, "Peak Sun Hours สูงเกินจริง"),
  productionDaysPerYear: days("จำนวนวันผลิตไฟต่อปี"),
  annualDegradationPct: percent("อัตราเสื่อมสภาพต่อปี", 5),

  // ── ขนาดระบบ ────────────────────────────────────────────────────────────
  workingDaysPerYear: days("จำนวนวันทำงานต่อปี"),
  workingUsageRatio: ratio("สัดส่วนการใช้ไฟช่วงเวลาทำงาน"),
  workingHoursPerDay: z
    .number()
    .finite()
    .min(0.5, "ชั่วโมงทำงานต่อวันต้องมากกว่า 0")
    .max(24, "ชั่วโมงทำงานต่อวันต้องไม่เกิน 24"),
  workingHourUtilization: ratio("สัดส่วนชั่วโมงที่ใช้ไฟเต็มกำลัง"),
  solarCoverageRatio: ratio("สัดส่วนภาระไฟที่ระบบชดเชย"),
  minSystemKw: z
    .number()
    .finite()
    .min(1, "ขนาดระบบขั้นต่ำต้องมากกว่า 0 kW")
    .max(100000, "ขนาดระบบขั้นต่ำสูงผิดปกติ"),
  dcAcRatioMin: z.number().finite().min(0.5, "DC/AC ratio ต่ำเกินไป").max(3, "DC/AC ratio สูงเกินไป"),
  dcAcRatioMax: z.number().finite().min(0.5, "DC/AC ratio ต่ำเกินไป").max(3, "DC/AC ratio สูงเกินไป"),

  // ── อัตราค่าไฟ TOU ─────────────────────────────────────────────────────
  peakEnergyRateBahtPerKwh: money("ค่าไฟ Peak", 30),
  offPeakEnergyRateBahtPerKwh: money("ค่าไฟ Off-Peak", 30),
  ftRateBahtPerKwh: money("ค่า Ft", 5),
  demandChargeBahtPerKw: money("ค่า Demand", 2000),
  peakUsageSharePct: percent("สัดส่วนการใช้ไฟช่วง Peak"),
  demandOffsetRatio: ratio("สัดส่วน kWp ที่ลด demand ได้"),

  // ── EPC ────────────────────────────────────────────────────────────────
  epcCostPerWp: money("ต้นทุน EPC ต่อ Wp", 100),
  epcMarginPct: percent("Margin EPC", 100),

  // ── PPA ────────────────────────────────────────────────────────────────
  ppaTermYears: years("อายุสัญญา PPA", 1, 30),
  ppaDiscountPct: percent("ส่วนลด PPA", 100),
  demandSavingDegradationPct: percent("การลดลงของค่า Demand ที่ประหยัดได้", 20),
};

// ---------------------------------------------------------------------------
//  1) Schema สำหรับหน้า /settings (22 ค่าของสูตรคำนวณ)
// ---------------------------------------------------------------------------

export const solarSettingsUpdateSchema = z
  .object(calculatorFields)
  .refine((v) => v.dcAcRatioMin < v.dcAcRatioMax, {
    message: "dcAcRatioMin ต้องน้อยกว่า dcAcRatioMax",
    path: ["dcAcRatioMax"],
  })
  .refine((v) => v.offPeakEnergyRateBahtPerKwh < v.peakEnergyRateBahtPerKwh, {
    message: "ค่าไฟ Off-Peak ต้องต่ำกว่า Peak",
    path: ["offPeakEnergyRateBahtPerKwh"],
  });

export type SolarSettingsUpdateInput = z.infer<typeof solarSettingsUpdateSchema>;

// ---------------------------------------------------------------------------
//  2) Schema เต็ม (46 ค่า) — สำหรับหน้าตั้งค่าครบทุกหมวดในอนาคต
// ---------------------------------------------------------------------------

export const settingsUpdateSchema = z
  .object({
    // ── ข้อมูลบริษัท ────────────────────────────────────────────────────
    companyName: z.string().trim().min(1, "ต้องระบุชื่อบริษัท").max(160),
    companyTaxId: z
      .string()
      .trim()
      .regex(/^\d{13}$/, "เลขประจำตัวผู้เสียภาษีต้องเป็นตัวเลข 13 หลัก"),
    companyAddress: z.string().trim().min(1, "ต้องระบุที่อยู่บริษัท").max(500),
    companyPhone: z.string().trim().min(1, "ต้องระบุเบอร์โทร").max(40),
    companyEmail: z.email("อีเมลไม่ถูกต้อง").max(160),

    // ── ฟิลด์ของสูตรคำนวณ (ชุดเดียวกับด้านบน) ─────────────────────────────
    ...calculatorFields,

    // ── ฟิลด์อื่น ๆ ที่ไม่ได้อยู่ในสูตรปัจจุบัน ────────────────────────────
    performanceRatio: z.number().finite().min(0.5, "PR ต่ำเกินไป").max(1, "PR ต้องไม่เกิน 1.0"),
    systemLifetimeYears: years("อายุโครงการ", 5, 40),
    co2FactorKgPerKwh: z
      .number()
      .finite()
      .min(0, "ค่า Emission Factor ต้องไม่ติดลบ")
      .max(2, "ค่า Emission Factor สูงผิดปกติ"),
    dcAcRatioTarget: z
      .number()
      .finite()
      .min(0.5, "DC/AC ratio ต่ำเกินไป")
      .max(3, "DC/AC ratio สูงเกินไป"),
    roofUsableAreaPct: percent("สัดส่วนพื้นที่หลังคาที่ใช้ได้", 100),
    exportRateBahtPerKwh: money("ราคารับซื้อไฟ", 30),
    selfConsumptionPct: percent("สัดส่วนใช้ไฟเอง"),
    electricityInflationPct: percent("เงินเฟ้อค่าไฟ", 20),
    discountRatePct: percent("อัตราคิดลด", 30),
    panelWarrantyYears: years("รับประกันแผง", 1, 40),
    inverterWarrantyYears: years("รับประกันอินเวอร์เตอร์", 1, 30),
    workmanshipWarrantyYears: years("รับประกันงานติดตั้ง", 1, 30),
    ppaRateBahtPerKwh: money("ราคา PPA", 30),
    ppaEscalationPct: percent("การปรับขึ้นราคา PPA", 20),

    // ── เอกสารใบเสนอราคา ────────────────────────────────────────────────
    quotationPrefix: z
      .string()
      .trim()
      .min(1, "ต้องระบุคำนำหน้าเลขที่ใบเสนอราคา")
      .max(10)
      .regex(/^[A-Za-z0-9-]+$/, "ใช้ได้เฉพาะ a-z A-Z 0-9 -"),
    quotationValidDays: z
      .number()
      .int("อายุใบเสนอราคาต้องเป็นจำนวนเต็มวัน")
      .min(1, "ต้องมีอายุอย่างน้อย 1 วัน")
      .max(365, "อายุใบเสนอราคาไม่ควรเกิน 1 ปี"),
    vatPct: percent("VAT", 30),
    withholdingTaxPct: percent("ภาษีหัก ณ ที่จ่าย", 30),
    quotationTerms: z.string().trim().max(4000, "ข้อความเงื่อนไขยาวเกิน 4,000 ตัวอักษร"),
  })
  .refine((v) => v.dcAcRatioMin < v.dcAcRatioTarget && v.dcAcRatioTarget < v.dcAcRatioMax, {
    message: "ต้องเรียงลำดับ dcAcRatioMin < dcAcRatioTarget < dcAcRatioMax",
    path: ["dcAcRatioTarget"],
  })
  .refine((v) => v.offPeakEnergyRateBahtPerKwh < v.peakEnergyRateBahtPerKwh, {
    message: "ค่าไฟ Off-Peak ต้องต่ำกว่า Peak",
    path: ["offPeakEnergyRateBahtPerKwh"],
  })
  .refine((v) => v.ppaRateBahtPerKwh < v.peakEnergyRateBahtPerKwh, {
    message: "ราคาขายไฟแบบ PPA ควรต่ำกว่าค่าไฟที่ลูกค้าจ่ายอยู่ (Peak)",
    path: ["ppaRateBahtPerKwh"],
  });

export type SettingsUpdateInput = z.infer<typeof settingsUpdateSchema>;
