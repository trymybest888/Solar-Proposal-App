-- Migration: ปรับตาราง Setting ให้รองรับสูตรคำนวณชุดที่ 2 (solarCalculator)
--
-- เขียน SQL เองแทนการให้ Prisma generate เพราะ Prisma มองการเปลี่ยนชื่อคอลัมน์เป็น
-- "drop + add" (ข้อมูลหาย) — ที่นี่ใช้ ALTER TABLE ... RENAME COLUMN เพื่อรักษาข้อมูลเดิม

-- ── 1) เปลี่ยนชื่อคอลัมน์เดิม 3 ตัว ────────────────────────────────────────
ALTER TABLE "Setting" RENAME COLUMN "tariffPeakBahtPerKwh" TO "peakEnergyRateBahtPerKwh";
ALTER TABLE "Setting" RENAME COLUMN "tariffOffPeakBahtPerKwh" TO "offPeakEnergyRateBahtPerKwh";
ALTER TABLE "Setting" RENAME COLUMN "epcBosCostPerWp" TO "epcCostPerWp";

-- ── 2) เพิ่มคอลัมน์ใหม่ 13 ตัว (มี DEFAULT เพื่อให้เพิ่มบนตารางที่มีข้อมูลได้) ──
-- กลุ่มการผลิตไฟฟ้า
ALTER TABLE "Setting" ADD COLUMN "productionDaysPerYear" INTEGER NOT NULL DEFAULT 261;

-- กลุ่มกติกาการออกแบบขนาดระบบ
ALTER TABLE "Setting" ADD COLUMN "workingDaysPerYear" INTEGER NOT NULL DEFAULT 261;
ALTER TABLE "Setting" ADD COLUMN "workingUsageRatio" REAL NOT NULL DEFAULT 0.85;
ALTER TABLE "Setting" ADD COLUMN "workingHoursPerDay" REAL NOT NULL DEFAULT 9;
ALTER TABLE "Setting" ADD COLUMN "workingHourUtilization" REAL NOT NULL DEFAULT 0.8;
ALTER TABLE "Setting" ADD COLUMN "solarCoverageRatio" REAL NOT NULL DEFAULT 0.8;
ALTER TABLE "Setting" ADD COLUMN "minSystemKw" REAL NOT NULL DEFAULT 30;

-- กลุ่มค่าไฟ TOU / demand
ALTER TABLE "Setting" ADD COLUMN "ftRateBahtPerKwh" REAL NOT NULL DEFAULT 0.1623;
ALTER TABLE "Setting" ADD COLUMN "demandChargeBahtPerKw" REAL NOT NULL DEFAULT 132.93;
ALTER TABLE "Setting" ADD COLUMN "peakUsageSharePct" REAL NOT NULL DEFAULT 72;
ALTER TABLE "Setting" ADD COLUMN "demandOffsetRatio" REAL NOT NULL DEFAULT 0.75;

-- กลุ่ม PPA
ALTER TABLE "Setting" ADD COLUMN "ppaDiscountPct" REAL NOT NULL DEFAULT 20;
ALTER TABLE "Setting" ADD COLUMN "demandSavingDegradationPct" REAL NOT NULL DEFAULT 0;
