/**
 * Type ที่ใช้ร่วมระหว่าง client และ server ของหน้า Settings
 */

/**
 * 22 ค่าที่ `src/lib/solarCalculator.ts` ใช้จริง
 * (ไม่รวมค่าของบริษัท/ใบเสนอราคา ซึ่งไม่ได้อยู่ในสูตรคำนวณ)
 */
export const CALCULATOR_SETTING_KEYS = [
  // ── การผลิตไฟฟ้า ──
  "peakSunHours",
  "productionDaysPerYear",
  "annualDegradationPct",
  // ── ขนาดระบบ ──
  "workingDaysPerYear",
  "workingUsageRatio",
  "workingHoursPerDay",
  "workingHourUtilization",
  "solarCoverageRatio",
  "minSystemKw",
  "dcAcRatioMin",
  "dcAcRatioMax",
  // ── อัตราค่าไฟ TOU ──
  "peakEnergyRateBahtPerKwh",
  "offPeakEnergyRateBahtPerKwh",
  "ftRateBahtPerKwh",
  "demandChargeBahtPerKw",
  "peakUsageSharePct",
  "demandOffsetRatio",
  // ── EPC ──
  "epcCostPerWp",
  "epcMarginPct",
  // ── PPA ──
  "ppaTermYears",
  "ppaDiscountPct",
  "demandSavingDegradationPct",
] as const;

export type CalculatorSettingKey = (typeof CALCULATOR_SETTING_KEYS)[number];

/** ค่าที่ API /api/settings ส่งกลับ */
export type SolarSettingsDto = Record<CalculatorSettingKey, number> & {
  updatedAt: string;
};
