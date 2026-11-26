import type { Prisma } from "../../generated/prisma/client";

/**
 * id ของ Setting แบบ singleton — ทั้งระบบมีแถวเดียวและใช้ id นี้เสมอ
 * (ข้อจำกัด "ต้องมีแถวเดียว" บังคับที่ชั้น service ไม่ใช่ DB)
 */
export const SETTINGS_ID = "default";

/**
 * ค่า default ของค่าคงที่ทุกตัวที่สูตรคำนวณใช้
 *
 * ที่มาของค่า:
 * - กลุ่มพลังงาน/ค่าไฟ ตรงกับสเปกสูตรคำนวณ (PSH 4.5, degradation 0.4%/ปี, ค่าไฟ TOU 4.1839/2.6037,
 *   Ft 0.1623, Demand 132.93 บาท/kW, Peak share 72%)
 * - กลุ่มเอกสาร/บริษัท เป็นข้อมูลตัวอย่างของบริษัทสมมติ
 *
 * `satisfies` ทำให้ TypeScript ฟ้องทันทีถ้า schema เพิ่ม/ลบ/เปลี่ยนชนิดฟิลด์
 * แต่ยังไม่มีการอัปเดตไฟล์นี้
 */
export const DEFAULT_SETTINGS = {
  // ── ข้อมูลบริษัท ────────────────────────────────────────────────────────
  companyName: "บริษัท เออีเอส เอ็นเนอร์จี จำกัด (AES)",
  companyTaxId: "0105560123456",
  companyAddress:
    "อาคารเออีเอส ทาวเวอร์ 99/9 ถนนพระราม 9 แขวงห้วยขวาง เขตห้วยขวาง กรุงเทพมหานคร 10310",
  companyPhone: "02-123-4567",
  companyEmail: "sales@aes-energy.co.th",

  // ── ทรัพยากรแสงอาทิตย์และสมรรถนะระบบ ───────────────────────────────────
  peakSunHours: 4.5,
  performanceRatio: 0.8,
  annualDegradationPct: 0.4,
  productionDaysPerYear: 261,
  systemLifetimeYears: 25,
  co2FactorKgPerKwh: 0.4999,

  // ── กติกาการออกแบบขนาดระบบ (สูตร sizing) ───────────────────────────────
  workingDaysPerYear: 261,
  workingUsageRatio: 0.85,
  workingHoursPerDay: 9,
  workingHourUtilization: 0.8,
  solarCoverageRatio: 0.8,
  minSystemKw: 30,
  dcAcRatioTarget: 1.15,
  dcAcRatioMin: 0.9,
  dcAcRatioMax: 1.3,
  roofUsableAreaPct: 75,

  // ── ค่าไฟ TOU และการประหยัด ─────────────────────────────────────────────
  peakEnergyRateBahtPerKwh: 4.1839,
  offPeakEnergyRateBahtPerKwh: 2.6037,
  ftRateBahtPerKwh: 0.1623,
  demandChargeBahtPerKw: 132.93,
  peakUsageSharePct: 72,
  demandOffsetRatio: 0.75,
  exportRateBahtPerKwh: 2.2,
  selfConsumptionPct: 90,
  electricityInflationPct: 3,
  discountRatePct: 5,

  // ── ต้นทุนฝั่ง EPC ──────────────────────────────────────────────────────
  epcCostPerWp: 15,
  epcMarginPct: 15,
  panelWarrantyYears: 25,
  inverterWarrantyYears: 10,
  workmanshipWarrantyYears: 5,

  // ── เงื่อนไขฝั่ง PPA ────────────────────────────────────────────────────
  ppaRateBahtPerKwh: 2.9,
  ppaEscalationPct: 0,
  ppaTermYears: 15,
  ppaDiscountPct: 20,
  demandSavingDegradationPct: 0,

  // ── เอกสารใบเสนอราคา ────────────────────────────────────────────────────
  quotationPrefix: "QT",
  quotationValidDays: 30,
  vatPct: 7,
  withholdingTaxPct: 3,
  quotationTerms: [
    "1. ราคาข้างต้นรวมค่าออกแบบ ติดตั้ง ทดสอบ และเดินระบบ (Turnkey) แล้ว",
    "2. ระยะเวลาดำเนินการติดตั้ง 30-45 วัน นับจากวันที่ลูกค้าชำระเงินงวดแรก",
    "3. เงื่อนไขการชำระเงิน: 50% เมื่อลงนามสัญญา / 50% เมื่อส่งมอบงานและทดสอบระบบสำเร็จ",
    "4. การรับประกันเป็นไปตามระยะที่ระบุไว้ในเอกสารแนบท้ายสัญญา",
    "5. ใบเสนอราคานี้มีอายุตามวันที่ระบุไว้ในเอกสาร",
  ].join("\n"),
} satisfies Omit<Prisma.SettingCreateInput, "id" | "createdAt" | "updatedAt">;

export type DefaultSettings = typeof DEFAULT_SETTINGS;
