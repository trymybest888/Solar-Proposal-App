/**
 * ============================================================================
 *  solarCalculator.ts — แกนคำนวณระบบโซลาร์เซลล์ (Pure Functions)
 * ============================================================================
 *
 *  หลักการ
 *  1) "Pure" — ไม่มี I/O, ไม่แตะ Prisma, ไม่มี Date.now() / Math.random()
 *     → input เดิมให้ output เดิมเสมอ → unit test ได้โดยไม่ต้องมีฐานข้อมูล
 *  2) "ไม่ hardcode ตัวเลขในสูตร" — ทุกค่าคงที่ทางธุรกิจ (ค่าไฟ, Ft, จำนวนวันทำงาน,
 *     สัดส่วน Peak, margin, ส่วนลด PPA ฯลฯ) รับผ่าน `SolarCalculationSettings`
 *     ซึ่งผู้เรียกโหลดมาจากตาราง Setting แล้วส่งเข้ามา
 *     ตัวเลขที่เหลือในโค้ดมีเฉพาะ "ค่าคงที่ของการแปลงหน่วย" (1000 W/kW, 100%, 12 เดือน)
 *     ซึ่งประกาศเป็น named constant ด้านล่าง
 *  3) ปัดเศษตามหน่วยของผลลัพธ์ — เงินปัด 2 ตำแหน่ง (สตางค์, กัน float artifact
 *     เช่น 623699.9999999999), อัตราค่าไฟ 4 ตำแหน่ง, payback 1 ตำแหน่ง,
 *     ส่วนปริมาณทางวิศวกรรม (kWh/kW/ratio) คืนค่าดิบ ให้ชั้น presentation ปัดเอง
 *
 *  การผูกกับตาราง Setting
 *  -----------------------
 *  `SolarCalculationSettings` ถูกออกแบบให้ชื่อฟิลด์ตรงกับคอลัมน์ใน Setting
 *  เพื่อให้เรียก `toSolarSettings(settingRow)` แล้วใช้ได้ทันที (ดูท้ายไฟล์)
 *  ฟิลด์ที่ Setting มีอยู่แล้ว: peakSunHours, annualDegradationPct,
 *  dcAcRatioMin, dcAcRatioMax, epcMarginPct, ppaTermYears
 *  ฟิลด์ที่ต้องเพิ่มใน Setting (ยังไม่มีใน schema ปัจจุบัน): ดูหมายเหตุท้ายไฟล์
 *
 *  ลำดับสูตร (ตรงตามสเปก)
 *    1. ขนาดระบบที่แนะนำ (kW)
 *    2. จำนวนแผง / kWp จริง / DC-AC ratio + สถานะเตือน
 *    3. พลังงานปีแรก + เงินที่ประหยัดได้ (ค่าไฟ TOU + ค่า Demand)
 *    4. EPC (ต้นทุน → ราคาขาย → ระยะคืนทุน)
 *    5. PPA 15 ปี (ส่วนลด 20% ของที่ประหยัดได้)
 * ============================================================================
 */

// ---------------------------------------------------------------------------
//  ค่าคงที่ของการแปลงหน่วย (ไม่ใช่ค่าทางธุรกิจ จึงไม่ต้องมาจาก Setting)
// ---------------------------------------------------------------------------

/** 1 kW = 1,000 W */
const WATTS_PER_KW = 1_000;
/** 12 เดือนต่อปี = ตัวแปลง "วันทำงานต่อปี" → "วันทำงานต่อเดือน" */
const MONTHS_PER_YEAR = 12;
/** ตัวแปลงสัดส่วน ↔ เปอร์เซ็นต์ */
const PERCENT = 100;

// ---------------------------------------------------------------------------
//  1) Type Definitions
// ---------------------------------------------------------------------------

/**
 * ชุดค่าคงที่ทั้งหมดที่สูตรใช้ — ต้องมาจากตาราง Setting
 * (ค่าใน `SOLAR_SETTINGS_DEFAULTS` เป็นเพียงค่าเริ่มต้นตอนยังไม่ตั้งค่าใน DB)
 */
export interface SolarCalculationSettings {
  // ── การใช้ไฟของหน้างาน (ใช้หาขนาดระบบ) ────────────────────────────────
  /** จำนวนวันทำงานต่อปี (Default 261 วัน) */
  workingDaysPerYear: number;
  /** สัดส่วนการใช้ไฟที่เกิดในช่วงเวลาทำงาน เทียบการใช้ไฟทั้งเดือน (Default 0.85) */
  workingUsageRatio: number;
  /** ชั่วโมงทำงานต่อวัน (Default 9 ชม.) */
  workingHoursPerDay: number;
  /** สัดส่วนของชั่วโมงทำงานที่มีการใช้ไฟเต็มกำลัง (Default 0.8) */
  workingHourUtilization: number;
  /** สัดส่วนภาระไฟที่ระบบโซลาร์จะชดเชย — ตัวคูณท้ายสูตร sizing (Default 0.8) */
  solarCoverageRatio: number;
  /** ขนาดระบบขั้นต่ำที่ยอมเสนอขาย (Default 30 kW) */
  minSystemKw: number;

  // ── การผลิตไฟฟ้า ────────────────────────────────────────────────────────
  /** ชั่วโมงแดดเต็มที่เฉลี่ยต่อวัน (Peak Sun Hours, Default 4.5) */
  peakSunHours: number;
  /** จำนวนวันที่ระบบผลิตไฟได้ต่อปี (Default 261) */
  productionDaysPerYear: number;
  /** อัตราเสื่อมสภาพของแผงต่อปี เป็นเปอร์เซ็นต์ (Default 0.4) */
  annualDegradationPct: number;

  // ── ค่าไฟ TOU (ก่อน VAT) ────────────────────────────────────────────────
  /** ค่าไฟช่วง Peak (บาท/kWh, Default 4.1839) */
  peakEnergyRateBahtPerKwh: number;
  /** ค่าไฟช่วง Off-Peak (บาท/kWh, Default 2.6037) */
  offPeakEnergyRateBahtPerKwh: number;
  /** ค่า Ft (บาท/kWh, Default 0.1623) — บวกเพิ่มทั้งสองช่วง */
  ftRateBahtPerKwh: number;
  /** ค่า Demand (บาท/kW/เดือน, Default 132.93) */
  demandChargeBahtPerKw: number;
  /** สัดส่วนพลังงานที่ผลิตได้ซึ่งถูกใช้ในช่วง Peak เป็นเปอร์เซ็นต์ (Default 72) */
  peakUsageSharePct: number;

  // ── เกณฑ์ตรวจ DC/AC ratio ───────────────────────────────────────────────
  /** ขอบล่างที่ถือว่าปกติ (Default 0.9) */
  dcAcRatioMin: number;
  /** ขอบบนที่ถือว่าปกติ (Default 1.3) */
  dcAcRatioMax: number;

  // ── EPC ─────────────────────────────────────────────────────────────────
  /** ต้นทุนงาน EPC ต่อ Wp (Default 15 บาท/Wp) */
  epcCostPerWp: number;
  /** Margin ที่บวกจากต้นทุน เป็นเปอร์เซ็นต์ (Default 15) */
  epcMarginPct: number;

  // ── PPA ─────────────────────────────────────────────────────────────────
  /** อายุสัญญา PPA (ปี, Default 15) */
  ppaTermYears: number;
  /** ส่วนลดที่ลูกค้าได้รับ เทียบกับเงินที่ประหยัดได้ เป็นเปอร์เซ็นต์ (Default 20) */
  ppaDiscountPct: number;
  /**
   * อัตราการลดลงของ "ค่า Demand ที่ประหยัดได้" ต่อปี (เปอร์เซ็นต์)
   * Default 0 = ค่า Demand คงที่ทุกปี (ไม่ผูกกับ degradation ของแผง)
   * เพราะความสามารถลด peak demand ขึ้นกับกำลังติดตั้ง ไม่ใช่ผลผลิต kWh
   */
  demandSavingDegradationPct: number;

  // ── เกณฑ์ค่า Demand ที่ลดได้ ────────────────────────────────────────────
  /**
   * สัดส่วนของ kWp ที่ถือว่าช่วยลด demand ได้ (Default 0.75)
   * ระบบโซลาร์ไม่ได้ลด demand ได้เต็มกำลัง เพราะมีช่วงที่แดดไม่พอ
   */
  demandOffsetRatio: number;
}

/** สถานะความเหมาะสมของ DC/AC ratio */
export type DcAcStatus = "OK" | "UNDERSIZED" | "OVERLOADED";

/** ผลลัพธ์ข้อ 1 — ขนาดระบบที่แนะนำ */
export interface SystemSizingResult {
  /** ไฟที่ใช้ในช่วงเวลาทำงานต่อวัน (kWh/วัน) */
  dailyWorkingUsageKwh: number;
  /** ไฟที่ใช้เฉลี่ยต่อเดือน (kWh/เดือน) */
  monthlyAverageKwh: number;
  /** ขนาดที่คำนวณได้ก่อนบังคับขั้นต่ำ (kW) — ยังไม่ปัด */
  rawSystemKw: number;
  /** ขนาดระบบสุดท้ายที่แนะนำ (kW) — ปัดขึ้นและไม่ต่ำกว่า minSystemKw */
  systemKw: number;
  /** true = ขนาดที่คำนวณได้ต่ำกว่าขั้นต่ำ และถูกดันขึ้นเป็น minSystemKw */
  isMinSystemSizeApplied: boolean;
}

/** ผลลัพธ์ข้อ 2 — จำนวนแผง / kWp จริง / DC-AC */
export interface PanelConfigurationResult {
  /** จำนวนแผงที่ต้องใช้ (ปัดขึ้นเป็นจำนวนเต็ม) */
  panelCount: number;
  /** กำลังแผงต่อแผ่น (Wp) */
  panelWatt: number;
  /** ขนาดระบบฝั่ง DC จริงหลังปัดจำนวนแผง (kWp) */
  actualKwp: number;
  /** กำลัง AC ต่ออินเวอร์เตอร์ 1 ตัว (kW) */
  inverterAcKw: number;
  /** จำนวนอินเวอร์เตอร์ */
  inverterCount: number;
  /** กำลัง AC รวม (kW) */
  totalInverterKw: number;
  /** DC/AC ratio = kWp จริง / กำลัง AC รวม */
  dcAcRatio: number;
  status: DcAcStatus;
  /** ข้อความเตือนภาษาไทย (null = ปกติ) */
  warning: string | null;
}

/** ผลลัพธ์ข้อ 3 — พลังงานที่ผลิตได้ */
export interface ProductionResult {
  /** พลังงานปีแรก (kWh) */
  year1ProductionKwh: number;
  /** ไฟฟ้าปีแรกที่ถูกใช้ช่วง Peak (kWh) */
  year1PeakKwh: number;
  /** ไฟฟ้าปีแรกที่ถูกใช้ช่วง Off-Peak (kWh) */
  year1OffPeakKwh: number;
}

/** ค่า Demand ที่ลดได้ของแต่ละเดือน */
export interface MonthlyDemandSaving {
  /** ลำดับเดือน 1-12 (ตามลำดับที่ส่งเข้ามา) */
  month: number;
  /** ค่า demand ตามบิลของเดือนนั้น (kW) */
  billDemandKw: number;
  /** demand ที่ระบบช่วยลดได้จริง (kW) = min(ratio × kWp, billDemandKw) */
  offsetKw: number;
  /** เงินที่ประหยัดได้จาก demand เดือนนั้น (บาท) */
  savingBaht: number;
}

/** ผลลัพธ์ข้อ 3 — เงินที่ประหยัดได้ในปีแรก */
export interface SavingsResult {
  year1PeakKwh: number;
  year1OffPeakKwh: number;
  /** อัตราค่าไฟช่วง Peak รวม Ft แล้ว (บาท/kWh) */
  peakEffectiveRateBahtPerKwh: number;
  /** อัตราค่าไฟช่วง Off-Peak รวม Ft แล้ว (บาท/kWh) */
  offPeakEffectiveRateBahtPerKwh: number;
  /** มูลค่าไฟฟ้าที่ประหยัดได้ (เฉพาะค่าพลังงาน) */
  energySavingBaht: number;
  /** ผลรวมค่า Demand ที่ลดได้ทั้งปี */
  demandSavingBaht: number;
  /** เงินที่ประหยัดต่อปี = energy + demand */
  totalSavingBaht: number;
  /** รายละเอียดค่า Demand รายเดือน */
  monthlyDemandSavings: MonthlyDemandSaving[];
}

/** ผลลัพธ์ข้อ 4 — EPC */
export interface EpcResult {
  /** ต้นทุนรวม (บาท) */
  costBaht: number;
  /** ราคาขายที่บวก margin แล้ว (บาท) */
  sellingPriceBaht: number;
  /** ระยะคืนทุน (ปี, ทศนิยม 1 ตำแหน่ง) — null ถ้าประหยัดได้ 0 */
  paybackYears: number | null;
}

/** ผลลัพธ์รายปีของสัญญา PPA */
export interface PpaYearResult {
  year: number;
  productionKwh: number;
  energySavingBaht: number;
  demandSavingBaht: number;
  totalSavingBaht: number;
  /** ส่วนที่ลูกค้าได้ (ส่วนลด %) */
  customerSavingBaht: number;
}

/** ผลลัพธ์ข้อ 5 — PPA */
export interface PpaResult {
  termYears: number;
  discountPct: number;
  /** ลูกค้าประหยัดได้ในปีแรก (บาท) */
  customerSavingYear1Baht: number;
  /** ลูกค้าประหยัดได้ตลอดอายุสัญญา (บาท) */
  customerSavingTotalBaht: number;
  /** รายละเอียดรายปี (ใช้ทำกราฟ/ตาราง) */
  years: PpaYearResult[];
}

/** อินพุตของฟังก์ชันหลัก `calculateSolarProposal` */
export interface SolarProposalInput {
  /** การใช้ไฟเฉลี่ยต่อเดือน (kWh/เดือน) — จาก MonthlyBill */
  monthlyAverageKwh: number;
  /** ค่า demand ตามบิลของแต่ละเดือน (kW) — สูงสุด 12 เดือน */
  monthlyBillDemandKw: number[];
  /** กำลังแผงต่อแผ่น (Wp) — จาก Equipment (category = PANEL) */
  panelWatt: number;
  /** กำลัง AC ต่ออินเวอร์เตอร์ 1 ตัว (kW) — จาก Equipment (category = INVERTER) */
  inverterAcKw: number;
  /** จำนวนอินเวอร์เตอร์ที่ใช้ */
  inverterCount: number;
  /** ค่าคงที่ทั้งหมด (จากตาราง Setting) */
  settings: SolarCalculationSettings;
}

/** ผลลัพธ์รวมทั้งหมด */
export interface SolarProposalResult {
  sizing: SystemSizingResult;
  panels: PanelConfigurationResult;
  production: ProductionResult;
  savings: SavingsResult;
  epc: EpcResult;
  ppa: PpaResult;
  /** ข้อความเตือนที่ควรแสดงให้ผู้ขายเห็น (เช่น ถูกบังคับขนาดขั้นต่ำ, บิลไม่ครบ 12 เดือน) */
  warnings: string[];
}

// ---------------------------------------------------------------------------
//  2) ค่าเริ่มต้น (ค่าเดียวกับที่ระบุในสเปก)
//     ⚠️ ใช้เฉพาะกรณีที่ยังไม่มีค่าในตาราง Setting — ในระบบจริงให้อ่านจาก Setting
// ---------------------------------------------------------------------------

export const SOLAR_SETTINGS_DEFAULTS: SolarCalculationSettings = Object.freeze({
  workingDaysPerYear: 261,
  workingUsageRatio: 0.85,
  workingHoursPerDay: 9,
  workingHourUtilization: 0.8,
  solarCoverageRatio: 0.8,
  minSystemKw: 30,

  peakSunHours: 4.5,
  productionDaysPerYear: 261,
  annualDegradationPct: 0.4,

  peakEnergyRateBahtPerKwh: 4.1839,
  offPeakEnergyRateBahtPerKwh: 2.6037,
  ftRateBahtPerKwh: 0.1623,
  demandChargeBahtPerKw: 132.93,
  peakUsageSharePct: 72,

  dcAcRatioMin: 0.9,
  dcAcRatioMax: 1.3,

  epcCostPerWp: 15,
  epcMarginPct: 15,

  ppaTermYears: 15,
  ppaDiscountPct: 20,
  demandSavingDegradationPct: 0,

  demandOffsetRatio: 0.75,
});

/**
 * รวมค่าจากแถว Setting เข้ากับค่าเริ่มต้น
 * - ค่าที่เป็น undefined / null / NaN จะถูกข้าม (ใช้ default แทน) เพื่อกันสูตรพัง
 *   เมื่อ Setting ยังไม่มีคอลัมน์นั้น หรือค่าถูกส่งมาไม่ครบ
 */
export function toSolarSettings(
  setting?: Partial<SolarCalculationSettings> | null,
): SolarCalculationSettings {
  if (!setting) return { ...SOLAR_SETTINGS_DEFAULTS };

  const merged = { ...SOLAR_SETTINGS_DEFAULTS };

  // วนตาม key ของ default เท่านั้น → ตัด field แปลกปลอมที่ไม่ได้ใช้ในสูตรออก
  for (const key of Object.keys(SOLAR_SETTINGS_DEFAULTS) as (keyof SolarCalculationSettings)[]) {
    const value = setting[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      merged[key] = value;
    }
  }

  return merged;
}

// ---------------------------------------------------------------------------
//  3) Helper ภายใน
// ---------------------------------------------------------------------------

/** ตรวจว่าค่าที่ต้องเป็นบวกถูกต้อง (โยน RangeError พร้อมข้อความภาษาไทย) */
function assertPositive(value: number, fieldName: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${fieldName} ต้องเป็นตัวเลขมากกว่า 0 (ได้รับ: ${value})`);
  }
}

/** ตรวจว่าค่าที่ต้องไม่ติดลบถูกต้อง */
function assertNonNegative(value: number, fieldName: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${fieldName} ต้องเป็นตัวเลขไม่ติดลบ (ได้รับ: ${value})`);
  }
}

/** ปัดทศนิยมตามจำนวนตำแหน่งที่กำหนด */
function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * ปัดเป็น "สตางค์" (2 ตำแหน่ง) สำหรับค่าที่เป็นเงิน
 * จำเป็นเพราะ float ทำให้ผลคูณอย่าง 15 × 41.58 × 1000 ได้ 623699.9999999999
 */
function roundMoney(value: number): number {
  return roundTo(value, 2);
}

/** ปัดอัตราค่าไฟ (บาท/kWh) เป็น 4 ตำแหน่ง ตามหลักที่การไฟฟ้าใช้ */
function roundRate(value: number): number {
  return roundTo(value, 4);
}

/**
 * ค่าที่เหลือหลังเสื่อมสภาพในปีที่ n (n เริ่มที่ 1)
 * ปีที่ 1 = ค่าเต็ม, ปีที่ 2 = ลดลง 1 ปี ฯลฯ
 */
export function applyAnnualDegradation(baseValue: number, year: number, degradationPct: number): number {
  if (year < 1) throw new RangeError(`year ต้องเริ่มที่ 1 (ได้รับ: ${year})`);
  const retentionPerYear = 1 - degradationPct / PERCENT; // เช่น 0.4% → 0.996
  return baseValue * retentionPerYear ** (year - 1);
}

// ---------------------------------------------------------------------------
//  4) สูตรที่ 1 — ขนาดระบบที่แนะนำ (kW)
// ---------------------------------------------------------------------------

/**
 * คำนวณขนาดระบบที่แนะนำจาก "ไฟที่ใช้ในช่วงเวลาทำงาน"
 *
 *   dailyWorkingUsageKwh = (monthlyAverageKwh × workingUsageRatio) / (workingDaysPerYear / 12)
 *   systemKw             = ceil( (dailyWorkingUsageKwh / (workingHoursPerDay × workingHourUtilization)) × solarCoverageRatio )
 *   systemKw             = max(systemKw, minSystemKw)
 *
 * หมายเหตุ: ค่า workingHourUtilization และ solarCoverageRatio ตั้งต้นเป็น 0.8 ทั้งคู่
 * จึงตัดกันเหลือ dailyWorkingUsageKwh / workingHoursPerDay — แต่แยกเป็นคนละพารามิเตอร์
 * เพราะเป็นนโยบายคนละเรื่อง (ประสิทธิภาพช่วงเวลาทำงาน vs สัดส่วนภาระที่ระบบชดเชย)
 */
export function calculateSystemSizing(
  monthlyAverageKwh: number,
  settings: SolarCalculationSettings,
): SystemSizingResult {
  assertNonNegative(monthlyAverageKwh, "monthlyAverageKwh");
  assertPositive(settings.workingDaysPerYear, "workingDaysPerYear");
  assertPositive(settings.workingUsageRatio, "workingUsageRatio");
  assertPositive(settings.workingHoursPerDay, "workingHoursPerDay");
  assertPositive(settings.workingHourUtilization, "workingHourUtilization");
  assertPositive(settings.solarCoverageRatio, "solarCoverageRatio");
  assertPositive(settings.minSystemKw, "minSystemKw");

  // ไฟที่ใช้ในช่วงเวลาทำงานต่อวัน = (ไฟเฉลี่ยต่อเดือน × สัดส่วนช่วงทำงาน) / วันทำงานต่อเดือน
  const workingDaysPerMonth = settings.workingDaysPerYear / MONTHS_PER_YEAR;
  const dailyWorkingUsageKwh = (monthlyAverageKwh * settings.workingUsageRatio) / workingDaysPerMonth;

  // กำลังไฟที่ต้องผลิตให้ทันต่อวัน → หารด้วย (ชั่วโมงทำงาน × สัดส่วนที่ใช้ไฟเต็ม) แล้วคูณสัดส่วนที่ระบบชดเชย
  const rawSystemKw =
    (dailyWorkingUsageKwh / (settings.workingHoursPerDay * settings.workingHourUtilization)) *
    settings.solarCoverageRatio;

  // ขนาดติดตั้งต้องเป็นจำนวนเต็ม kW (ปัดขึ้น) และไม่ต่ำกว่าขั้นต่ำที่บริษัทกำหนด
  const roundedSystemKw = Math.ceil(rawSystemKw);
  const systemKw = Math.max(roundedSystemKw, settings.minSystemKw);

  return {
    monthlyAverageKwh,
    dailyWorkingUsageKwh,
    rawSystemKw,
    systemKw,
    isMinSystemSizeApplied: roundedSystemKw < settings.minSystemKw,
  };
}

// ---------------------------------------------------------------------------
//  5) สูตรที่ 2 — จำนวนแผง, kWp จริง และ DC/AC ratio
// ---------------------------------------------------------------------------

/**
 * คำนวณจำนวนแผงและตรวจ DC/AC ratio
 *
 *   panelCount      = ceil(systemKw × 1000 / panelWatt)
 *   actualKwp       = panelCount × panelWatt / 1000
 *   totalInverterKw = inverterAcKw × inverterCount
 *   dcAcRatio       = actualKwp / totalInverterKw
 *
 *   dcAcRatio <  0.9  → อินเวอร์เตอร์ใหญ่เกินไป
 *   dcAcRatio >  1.3  → อินเวอร์เตอร์จะตัดกำลัง (clipping)
 *   0.9 – 1.3         → ปกติ
 */
export function calculatePanelConfiguration(params: {
  systemKw: number;
  panelWatt: number;
  inverterAcKw: number;
  inverterCount: number;
  settings: SolarCalculationSettings;
}): PanelConfigurationResult {
  const { systemKw, panelWatt, inverterAcKw, inverterCount, settings } = params;

  assertPositive(systemKw, "systemKw");
  assertPositive(panelWatt, "panelWatt");
  assertPositive(inverterAcKw, "inverterAcKw");
  assertPositive(inverterCount, "inverterCount");
  assertPositive(settings.dcAcRatioMin, "dcAcRatioMin");
  assertPositive(settings.dcAcRatioMax, "dcAcRatioMax");

  // จำนวนแผง = กำลังที่ต้องการ (W) ÷ กำลังต่อแผ่น (Wp) แล้วปัดขึ้นเป็นแผ่นเต็ม
  const panelCount = Math.ceil((systemKw * WATTS_PER_KW) / panelWatt);

  // ขนาด DC จริงหลังปัดจำนวนแผงแล้ว (kWp)
  const actualKwp = (panelCount * panelWatt) / WATTS_PER_KW;

  // กำลัง AC รวมของอินเวอร์เตอร์ทุกตัว
  const totalInverterKw = inverterAcKw * inverterCount;

  // DC/AC ratio = กำลัง DC จริง ÷ กำลัง AC รวม
  const dcAcRatio = actualKwp / totalInverterKw;

  // ── ตรวจสถานะตามเกณฑ์ใน Setting ──
  let status: DcAcStatus = "OK";
  let warning: string | null = null;

  if (dcAcRatio < settings.dcAcRatioMin) {
    // DC น้อยกว่า AC มาก → จ่ายเงินซื้ออินเวอร์เตอร์เกินความจำเป็น
    status = "UNDERSIZED";
    warning = "อินเวอร์เตอร์ใหญ่เกินไป";
  } else if (dcAcRatio > settings.dcAcRatioMax) {
    // DC สูงกว่า AC มาก → อินเวอร์เตอร์จะ clipping ช่วงแดดจัด
    status = "OVERLOADED";
    warning = "อินเวอร์เตอร์จะตัดกำลัง";
  }

  return {
    panelCount,
    panelWatt,
    actualKwp,
    inverterAcKw,
    inverterCount,
    totalInverterKw,
    dcAcRatio,
    status,
    warning,
  };
}

// ---------------------------------------------------------------------------
//  6) สูตรที่ 3 — พลังงานที่ผลิตได้ และเงินที่ประหยัดได้
// ---------------------------------------------------------------------------

/**
 * พลังงานปีแรก (kWh)
 *
 *   year1ProductionKwh = actualKwp × peakSunHours × productionDaysPerYear
 *
 * แล้วแบ่งตามสัดส่วนการใช้ไฟ: Peak = peakUsageSharePct%, Off-Peak = ที่เหลือ
 */
export function calculateProduction(
  actualKwp: number,
  settings: SolarCalculationSettings,
): ProductionResult {
  assertNonNegative(actualKwp, "actualKwp");
  assertPositive(settings.peakSunHours, "peakSunHours");
  assertPositive(settings.productionDaysPerYear, "productionDaysPerYear");
  if (settings.peakUsageSharePct < 0 || settings.peakUsageSharePct > PERCENT) {
    throw new RangeError(`peakUsageSharePct ต้องอยู่ระหว่าง 0-100 (ได้รับ: ${settings.peakUsageSharePct})`);
  }

  // พลังงานที่ผลิตได้ปีแรก = ขนาด DC × ชั่วโมงแดดเฉลี่ย × จำนวนวันที่ผลิตได้
  const year1ProductionKwh = actualKwp * settings.peakSunHours * settings.productionDaysPerYear;

  // แบ่งพลังงานตามช่วงเวลาที่ถูกใช้ (Peak 72% / Off-Peak 28% ตามค่าใน Setting)
  const peakShare = settings.peakUsageSharePct / PERCENT;
  const year1PeakKwh = year1ProductionKwh * peakShare;
  const year1OffPeakKwh = year1ProductionKwh * (1 - peakShare);

  return { year1ProductionKwh, year1PeakKwh, year1OffPeakKwh };
}

/**
 * เงินที่ประหยัดได้ในปีแรก
 *
 *   peakRate    = peakEnergyRate + ft
 *   offPeakRate = offPeakEnergyRate + ft
 *   energySaving = peakKwh × peakRate + offPeakKwh × offPeakRate
 *
 *   offsetKw(เดือน m)  = min(demandOffsetRatio × actualKwp, billDemandKw(m))
 *   demandSaving       = Σ offsetKw(m) × demandChargeBahtPerKw   (รวมทุกเดือนที่ส่งมา)
 *   totalSaving        = energySaving + demandSaving
 */
export function calculateFirstYearSavings(params: {
  year1PeakKwh: number;
  year1OffPeakKwh: number;
  actualKwp: number;
  monthlyBillDemandKw: number[];
  settings: SolarCalculationSettings;
}): SavingsResult {
  const { year1PeakKwh, year1OffPeakKwh, actualKwp, monthlyBillDemandKw, settings } = params;

  assertNonNegative(year1PeakKwh, "year1PeakKwh");
  assertNonNegative(year1OffPeakKwh, "year1OffPeakKwh");
  assertNonNegative(actualKwp, "actualKwp");
  assertNonNegative(settings.ftRateBahtPerKwh, "ftRateBahtPerKwh");
  assertNonNegative(settings.demandChargeBahtPerKw, "demandChargeBahtPerKw");
  assertNonNegative(settings.demandOffsetRatio, "demandOffsetRatio");

  // อัตราค่าไฟจริงต่อหน่วย = ค่าไฟฐาน + Ft (บวกทั้งสองช่วง)
  const peakEffectiveRateBahtPerKwh = roundRate(
    settings.peakEnergyRateBahtPerKwh + settings.ftRateBahtPerKwh,
  );
  const offPeakEffectiveRateBahtPerKwh = roundRate(
    settings.offPeakEnergyRateBahtPerKwh + settings.ftRateBahtPerKwh,
  );

  // มูลค่าไฟฟ้าที่ประหยัดได้ = หน่วยไฟช่วง Peak × อัตรา Peak + หน่วยไฟช่วง Off-Peak × อัตรา Off-Peak
  const energySavingBaht = roundMoney(
    year1PeakKwh * peakEffectiveRateBahtPerKwh + year1OffPeakKwh * offPeakEffectiveRateBahtPerKwh,
  );

  // กำลังที่ระบบช่วยลด demand ได้ต่อเนื่อง (ไม่เกินความต้องการจริงของแต่ละเดือน)
  const maxOffsetKw = settings.demandOffsetRatio * actualKwp;

  // คำนวณค่า Demand ที่ลดได้เป็นรายเดือน แล้วรวมทั้งปี
  const monthlyDemandSavings: MonthlyDemandSaving[] = monthlyBillDemandKw.map((billDemandKw, index) => {
    assertNonNegative(billDemandKw, `monthlyBillDemandKw[${index}]`);

    // ลดได้ไม่เกิน demand ที่หน้างานใช้จริงในเดือนนั้น
    const offsetKw = Math.min(maxOffsetKw, billDemandKw);

    return {
      month: index + 1,
      billDemandKw,
      offsetKw,
      // ค่า Demand ที่ลดได้ (บาท) = kW ที่ลดได้ × อัตราค่า Demand
      savingBaht: roundMoney(offsetKw * settings.demandChargeBahtPerKw),
    };
  });

  const demandSavingBaht = roundMoney(
    monthlyDemandSavings.reduce((sum, item) => sum + item.savingBaht, 0),
  );

  return {
    year1PeakKwh,
    year1OffPeakKwh,
    peakEffectiveRateBahtPerKwh,
    offPeakEffectiveRateBahtPerKwh,
    energySavingBaht,
    demandSavingBaht,
    totalSavingBaht: roundMoney(energySavingBaht + demandSavingBaht),
    monthlyDemandSavings,
  };
}

// ---------------------------------------------------------------------------
//  7) สูตรที่ 4 — EPC
// ---------------------------------------------------------------------------

/**
 * ต้นทุน/ราคาขาย/ระยะคืนทุนของทางเลือก EPC (ลูกค้าซื้อขาด)
 *
 *   costBaht        = epcCostPerWp × actualKwp × 1000
 *   sellingPriceBaht = costBaht × (1 + epcMarginPct/100)
 *   paybackYears    = round(sellingPriceBaht / firstYearSavingBaht, 1)
 *
 * หมายเหตุ: payback เป็นแบบ "ไม่คิดมูลค่าเวลา" (simple payback) ตามสเปก
 */
export function calculateEpc(params: {
  actualKwp: number;
  firstYearSavingBaht: number;
  settings: SolarCalculationSettings;
}): EpcResult {
  const { actualKwp, firstYearSavingBaht, settings } = params;

  assertNonNegative(actualKwp, "actualKwp");
  assertNonNegative(firstYearSavingBaht, "firstYearSavingBaht");
  assertNonNegative(settings.epcCostPerWp, "epcCostPerWp");
  assertNonNegative(settings.epcMarginPct, "epcMarginPct");

  // ต้นทุนงาน EPC = ต้นทุนต่อ Wp × กำลังติดตั้ง (W)
  const costBaht = roundMoney(settings.epcCostPerWp * actualKwp * WATTS_PER_KW);

  // ราคาขาย = ต้นทุน + margin
  const sellingPriceBaht = roundMoney(costBaht * (1 + settings.epcMarginPct / PERCENT));

  // ระยะคืนทุน = ราคาขาย ÷ เงินที่ประหยัดได้ปีแรก (ถ้าประหยัดไม่ได้เลย → คำนวณไม่ได้)
  const paybackYears =
    firstYearSavingBaht > 0 ? roundTo(sellingPriceBaht / firstYearSavingBaht, 1) : null;

  return { costBaht, sellingPriceBaht, paybackYears };
}

// ---------------------------------------------------------------------------
//  8) สูตรที่ 5 — PPA (สัญญา 15 ปี ส่วนลด 20%)
// ---------------------------------------------------------------------------

/**
 * PPA: ลูกค้าไม่ลงทุน แต่ได้ส่วนลดจากเงินที่ประหยัดได้
 *
 *   customerSaving(year n) = (energySaving × (1-deg)^(n-1) + demandSaving × (1-demandDeg)^(n-1)) × discountPct/100
 *   total                  = Σ_{n=1..ppaTermYears} customerSaving(n)
 *
 * การลดลงของผลผลิต: ใช้ `annualDegradationPct` (0.4%/ปี) กับส่วนพลังงาน
 * ส่วนค่า Demand ใช้ `demandSavingDegradationPct` ซึ่ง **default = 0 (คงที่ทุกปี)**
 * เพราะกำลังที่ลด demand ได้ขึ้นกับขนาดติดตั้ง ไม่ได้ลดลงตามผลผลิต kWh
 * (ถ้าต้องการให้ลดลงด้วย ให้ตั้งค่านี้เป็น 0.4 ใน Setting)
 */
export function calculatePpa(params: {
  year1EnergySavingBaht: number;
  year1DemandSavingBaht: number;
  year1ProductionKwh: number;
  settings: SolarCalculationSettings;
}): PpaResult {
  const { year1EnergySavingBaht, year1DemandSavingBaht, year1ProductionKwh, settings } = params;

  assertNonNegative(year1EnergySavingBaht, "year1EnergySavingBaht");
  assertNonNegative(year1DemandSavingBaht, "year1DemandSavingBaht");
  assertNonNegative(year1ProductionKwh, "year1ProductionKwh");
  assertPositive(settings.ppaTermYears, "ppaTermYears");
  if (settings.ppaDiscountPct < 0 || settings.ppaDiscountPct > PERCENT) {
    throw new RangeError(`ppaDiscountPct ต้องอยู่ระหว่าง 0-100 (ได้รับ: ${settings.ppaDiscountPct})`);
  }
  if (settings.annualDegradationPct < 0 || settings.annualDegradationPct >= PERCENT) {
    throw new RangeError(
      `annualDegradationPct ต้องอยู่ระหว่าง 0 ถึงน้อยกว่า 100 (ได้รับ: ${settings.annualDegradationPct})`,
    );
  }

  const years: PpaYearResult[] = [];

  // วนทีละปีตลอดอายุสัญญา (15 ปี) คิดผลผลิตและเงินที่ประหยัดได้หลังเสื่อมสภาพ
  for (let year = 1; year <= settings.ppaTermYears; year += 1) {
    const productionKwh = applyAnnualDegradation(
      year1ProductionKwh,
      year,
      settings.annualDegradationPct,
    );
    const energySavingBaht = applyAnnualDegradation(
      year1EnergySavingBaht,
      year,
      settings.annualDegradationPct,
    );
    const demandSavingBaht = applyAnnualDegradation(
      year1DemandSavingBaht,
      year,
      settings.demandSavingDegradationPct,
    );

    const totalSavingBaht = energySavingBaht + demandSavingBaht;

    years.push({
      year,
      productionKwh,
      energySavingBaht: roundMoney(energySavingBaht),
      demandSavingBaht: roundMoney(demandSavingBaht),
      totalSavingBaht: roundMoney(totalSavingBaht),
      // ลูกค้าได้ส่วนลดเป็น % ของเงินที่ประหยัดได้ในปีนั้น
      customerSavingBaht: roundMoney(totalSavingBaht * (settings.ppaDiscountPct / PERCENT)),
    });
  }

  // ลูกค้าประหยัดปีแรก = ส่วนลด % ของเงินที่ประหยัดได้ปีแรก
  const customerSavingYear1Baht = years[0]?.customerSavingBaht ?? 0;

  // ประหยัดตลอดสัญญา = ผลรวมทุกปี (ผลผลิตลดลง 0.4%/ปี, ค่า Demand คงที่)
  const customerSavingTotalBaht = roundMoney(
    years.reduce((sum, item) => sum + item.customerSavingBaht, 0),
  );

  return {
    termYears: settings.ppaTermYears,
    discountPct: settings.ppaDiscountPct,
    customerSavingYear1Baht,
    customerSavingTotalBaht,
    years,
  };
}

// ---------------------------------------------------------------------------
//  9) ฟังก์ชันหลัก — ประกอบทุกสูตรเข้าด้วยกัน
// ---------------------------------------------------------------------------

/**
 * คำนวณข้อเสนอทั้งหมด (sizing → panels → production → savings → EPC → PPA)
 *
 * ผู้เรียก (service layer) มีหน้าที่โหลด Setting/Equipment/MonthlyBill แล้วส่งเข้ามา
 * ฟังก์ชันนี้ไม่แตะฐานข้อมูล จึงเรียกซ้ำได้และ test ได้ด้วย fixture
 */
export function calculateSolarProposal(input: SolarProposalInput): SolarProposalResult {
  const { monthlyAverageKwh, monthlyBillDemandKw, panelWatt, inverterAcKw, inverterCount, settings } =
    input;

  const warnings: string[] = [];

  // ── 1) ขนาดระบบ ──
  const sizing = calculateSystemSizing(monthlyAverageKwh, settings);
  if (sizing.isMinSystemSizeApplied) {
    warnings.push(
      `ขนาดที่คำนวณได้ (${sizing.rawSystemKw.toFixed(1)} kW) ต่ำกว่าขนาดขั้นต่ำ จึงปรับเป็น ${settings.minSystemKw} kW`,
    );
  }

  // ── 2) จำนวนแผง + DC/AC ──
  const panels = calculatePanelConfiguration({
    systemKw: sizing.systemKw,
    panelWatt,
    inverterAcKw,
    inverterCount,
    settings,
  });
  if (panels.warning) {
    warnings.push(`${panels.warning} (DC/AC = ${panels.dcAcRatio.toFixed(2)})`);
  }

  // ── 3) พลังงาน + เงินที่ประหยัดได้ ──
  const production = calculateProduction(panels.actualKwp, settings);

  if (monthlyBillDemandKw.length === 0) {
    warnings.push("ไม่มีข้อมูล demand จากบิล จึงยังไม่คิดส่วนที่ประหยัดได้จากค่า Demand");
  } else if (monthlyBillDemandKw.length < MONTHS_PER_YEAR) {
    warnings.push(
      `ข้อมูล demand มีเพียง ${monthlyBillDemandKw.length} เดือน (จาก 12 เดือน) — ค่า Demand ที่ประหยัดได้อาจต่ำกว่าความจริง`,
    );
  }

  const savings = calculateFirstYearSavings({
    year1PeakKwh: production.year1PeakKwh,
    year1OffPeakKwh: production.year1OffPeakKwh,
    actualKwp: panels.actualKwp,
    monthlyBillDemandKw,
    settings,
  });

  // ── 4) EPC ──
  const epc = calculateEpc({
    actualKwp: panels.actualKwp,
    firstYearSavingBaht: savings.totalSavingBaht,
    settings,
  });
  if (epc.paybackYears === null) {
    warnings.push("ไม่สามารถคำนวณระยะคืนทุนได้ เพราะเงินที่ประหยัดได้เป็น 0");
  }

  // ── 5) PPA ──
  const ppa = calculatePpa({
    year1EnergySavingBaht: savings.energySavingBaht,
    year1DemandSavingBaht: savings.demandSavingBaht,
    year1ProductionKwh: production.year1ProductionKwh,
    settings,
  });

  return { sizing, panels, production, savings, epc, ppa, warnings };
}

// ---------------------------------------------------------------------------
//  10) ป้ายข้อความสำหรับแสดงผล (ให้ UI ใช้ร่วมกัน ไม่ต้องเขียนซ้ำ)
// ---------------------------------------------------------------------------

export const DC_AC_STATUS_LABEL: Record<DcAcStatus, string> = {
  OK: "ปกติ",
  UNDERSIZED: "อินเวอร์เตอร์ใหญ่เกินไป",
  OVERLOADED: "อินเวอร์เตอร์จะตัดกำลัง",
};

// ---------------------------------------------------------------------------
//  11) การผูกฟิลด์กับตาราง Setting (mapping)
// ---------------------------------------------------------------------------
//
//  ไฟล์นี้เป็น pure module จึงไม่อ่านฐานข้อมูลเอง — `src/features/calculation/service.ts`
//  เป็นผู้โหลดแถว Setting (id = "default") แล้วส่งเข้าฟังก์ชัน:
//
//      const setting = await prisma.setting.findUnique({ where: { id: SETTINGS_ID } });
//      const proposal = calculateSolarProposal({
//        monthlyAverageKwh,                  // จาก MonthlyBill (ผลรวม ÷ จำนวนเดือน)
//        monthlyBillDemandKw,                // จาก MonthlyBill.demandKw
//        panelWatt: panel.wp!,               // จาก Equipment (category = PANEL)
//        inverterAcKw: inverter.kwAc!,       // จาก Equipment (category = INVERTER)
//        inverterCount: project.inverterCount ?? 1,
//        settings: toSolarSettings(setting),
//      });
//
//  ทุกฟิลด์ใน SolarCalculationSettings มีคอลัมน์ชื่อเดียวกันใน Setting แล้ว
//  (migration `20261126091000_calc_settings_fields` — เปลี่ยนชื่อ 3 คอลัมน์ + เพิ่ม 13 คอลัมน์)
//
//  | ฟิลด์                             | Default | ใช้ในสูตร                         |
//  | --------------------------------- | ------- | --------------------------------- |
//  | workingDaysPerYear                | 261     | sizing: วันทำงาน → วันทำงาน/เดือน |
//  | workingUsageRatio                 | 0.85    | sizing: สัดส่วนไฟช่วงเวลาทำงาน    |
//  | workingHoursPerDay                | 9       | sizing: ชั่วโมงทำงาน/วัน          |
//  | workingHourUtilization            | 0.8     | sizing: ชั่วโมงที่ใช้ไฟเต็มกำลัง  |
//  | solarCoverageRatio                | 0.8     | sizing: ภาระที่ระบบชดเชย          |
//  | minSystemKw                       | 30      | sizing: ขนาดขั้นต่ำ               |
//  | peakSunHours                      | 4.5     | production: พลังงานปีแรก          |
//  | productionDaysPerYear             | 261     | production: จำนวนวันผลิต/ปี       |
//  | annualDegradationPct              | 0.4     | PPA: ผลผลิตลดลงต่อปี              |
//  | dcAcRatioMin / Max                | 0.9/1.3 | panels: เกณฑ์เตือน DC/AC          |
//  | peakEnergyRateBahtPerKwh          | 4.1839  | savings: ค่าไฟช่วง Peak           |
//  | offPeakEnergyRateBahtPerKwh       | 2.6037  | savings: ค่าไฟช่วง Off-Peak       |
//  | ftRateBahtPerKwh                  | 0.1623  | savings: Ft ที่บวกทั้งสองช่วง     |
//  | peakUsageSharePct                 | 72      | production: แบ่ง Peak/Off-Peak    |
//  | demandChargeBahtPerKw             | 132.93  | savings: ค่า Demand ที่ลดได้      |
//  | demandOffsetRatio                 | 0.75    | savings: เพดาน kW ที่ลด demand    |
//  | epcCostPerWp                      | 15      | EPC: ต้นทุนต่อ Wp                 |
//  | epcMarginPct                      | 15      | EPC: ราคาขาย                      |
//  | ppaTermYears                      | 15      | PPA: จำนวนปี                     |
//  | ppaDiscountPct                    | 20      | PPA: ส่วนลดของลูกค้า              |
//  | demandSavingDegradationPct        | 0       | PPA: ค่า Demand คงที่/ลดลง        |
//
