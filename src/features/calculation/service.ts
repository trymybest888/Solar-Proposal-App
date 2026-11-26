import { Prisma } from "@/generated/prisma/client";
import { SETTINGS_ID } from "@/features/settings/defaults";
import { prisma } from "@/lib/prisma";
import {
  calculateSolarProposal,
  toSolarSettings,
  type SolarCalculationSettings,
  type SolarProposalResult,
} from "@/lib/solarCalculator";

/**
 * Service layer ของการคำนวณ (ขั้นที่ 4)
 *
 * หน้าที่: รวมข้อมูลจาก 3 แหล่ง (Setting / Equipment / MonthlyBill) → เรียก pure calculator
 * → บันทึกผลลง Project ทั้งแบบคอลัมน์สรุปและ snapshot JSON
 *
 * ไฟล์นี้เป็นชั้นเดียวที่แตะ Prisma — ตัวสูตรยัง pure และ test แยกได้
 */

/** 1 ตัน = 1,000 kg (แปลงค่า CO₂ จาก kg เป็น ton) */
const KG_PER_TON = 1_000;

export type CalculationErrorCode =
  | "PROJECT_NOT_FOUND"
  | "SETTINGS_NOT_FOUND"
  | "NO_BILLS"
  | "PANEL_NOT_SELECTED"
  | "PANEL_SPEC_MISSING"
  | "INVERTER_NOT_SELECTED"
  | "INVERTER_SPEC_MISSING";

/** error ที่เกิดจากข้อมูลตั้งต้นของโครงการยังไม่พร้อม (ไม่ใช่ bug) — UI เอาไว้แสดงคำแนะนำ */
export class CalculationError extends Error {
  constructor(
    readonly code: CalculationErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "CalculationError";
  }
}

/** ข้อมูลที่บันทึกเป็น snapshot (โครงสร้างเดียวกับ docs/calculation-spec.md) */
export interface CalculationSnapshot {
  version: number;
  calculatedAt: string;
  inputs: {
    monthlyAverageKwh: number;
    billMonths: number;
    monthlyBillDemandKw: number[];
    panelCode: string;
    panelWatt: number;
    inverterCode: string;
    inverterAcKw: number;
    inverterCount: number;
    /** ค่า Emission Factor ที่ใช้ (ไม่ได้อยู่ใน SolarCalculationSettings แต่ใช้คำนวณ CO₂) */
    co2FactorKgPerKwh: number;
    settings: SolarCalculationSettings;
  };
  sizing: SolarProposalResult["sizing"];
  panels: SolarProposalResult["panels"];
  production: SolarProposalResult["production"];
  savings: SolarProposalResult["savings"];
  epc: SolarProposalResult["epc"];
  ppa: SolarProposalResult["ppa"];
  co2ReductionTonsPerYear: number;
  warnings: string[];
}

export interface ProjectCalculationResult {
  projectId: string;
  projectCode: string;
  result: SolarProposalResult;
  snapshot: CalculationSnapshot;
}

// ---------------------------------------------------------------------------
//  Helper
// ---------------------------------------------------------------------------

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/**
 * โหลด Setting + Project (พร้อมบิลและอุปกรณ์) แล้วสร้างอินพุตของ calculator
 * โยน CalculationError พร้อมข้อความภาษาไทยถ้าข้อมูลยังไม่ครบ
 */
async function loadCalculationContext(projectId: string) {
  // 1) Setting (singleton) — ถ้าไม่มีแปลว่ายังไม่ seed
  const setting = await prisma.setting.findUnique({ where: { id: SETTINGS_ID } });
  if (!setting) {
    throw new CalculationError(
      "SETTINGS_NOT_FOUND",
      "ยังไม่มีค่า Setting ในระบบ — รัน `npm run db:seed` ก่อน",
    );
  }

  // 2) โครงการพร้อมบิล (เรียงตามเดือน) และอุปกรณ์ที่เลือก
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: {
      panel: true,
      inverter: true,
      bills: { orderBy: { period: "asc" } },
    },
  });
  if (!project) {
    throw new CalculationError("PROJECT_NOT_FOUND", `ไม่พบโครงการ id: ${projectId}`);
  }

  // 3) ต้องมีบิลค่าไฟอย่างน้อย 1 เดือน
  if (project.bills.length === 0) {
    throw new CalculationError(
      "NO_BILLS",
      "ยังไม่มีบิลค่าไฟ — กรอกหรืออัปโหลดบิลก่อนคำนวณ",
    );
  }

  // 4) ต้องเลือกแผงที่ระบุกำลังไฟได้
  if (!project.panel) {
    throw new CalculationError("PANEL_NOT_SELECTED", "ยังไม่ได้เลือกแผงโซลาร์ในโครงการนี้");
  }
  if (!project.panel.wp) {
    throw new CalculationError(
      "PANEL_SPEC_MISSING",
      `แผง ${project.panel.code} ไม่มีค่ากำลังไฟ (wp) — แก้ไขที่หน้า Equipment`,
    );
  }

  // 5) ต้องเลือกอินเวอร์เตอร์ที่ระบุกำลัง AC ได้
  if (!project.inverter) {
    throw new CalculationError("INVERTER_NOT_SELECTED", "ยังไม่ได้เลือกอินเวอร์เตอร์ในโครงการนี้");
  }
  if (!project.inverter.kwAc) {
    throw new CalculationError(
      "INVERTER_SPEC_MISSING",
      `อินเวอร์เตอร์ ${project.inverter.code} ไม่มีค่ากำลัง AC (kwAc) — แก้ไขที่หน้า Equipment`,
    );
  }

  // ── เตรียมอินพุตให้ calculator ─────────────────────────────────────────
  const billMonths = project.bills.length;
  const totalKwh = project.bills.reduce((sum, bill) => sum + bill.totalKwh, 0);

  // ค่า demand ที่ไม่มีข้อมูล (null) ถือเป็น 0 เพื่อไม่ให้สูตร min() ผิดพลาด
  const monthlyBillDemandKw = project.bills.map((bill) => bill.demandKw ?? 0);

  const settings = toSolarSettings(setting);

  return {
    setting,
    project,
    settings,
    monthlyAverageKwh: totalKwh / billMonths,
    monthlyBillDemandKw,
    panelWatt: project.panel.wp,
    inverterAcKw: project.inverter.kwAc,
    inverterCount: project.inverterCount ?? 1,
  };
}

// ---------------------------------------------------------------------------
//  API หลัก
// ---------------------------------------------------------------------------

/**
 * คำนวณโดยไม่บันทึกผล (ใช้ทำ preview ก่อนกดยืนยัน)
 */
export async function calculateProject(projectId: string): Promise<ProjectCalculationResult> {
  const context = await loadCalculationContext(projectId);
  const {
    project,
    // `setting` = แถว Setting ดิบ (มีทุกคอลัมน์) — ใช้กับค่าที่อยู่นอกสัญญาของ calculator
    setting,
    settings,
    monthlyAverageKwh,
    monthlyBillDemandKw,
    panelWatt,
    inverterAcKw,
    inverterCount,
  } = context;

  const result = calculateSolarProposal({
    monthlyAverageKwh,
    monthlyBillDemandKw,
    panelWatt,
    inverterAcKw,
    inverterCount,
    settings,
  });

  // คาร์บอนที่ลดได้ = พลังงานปีแรก × emission factor (kgCO2/kWh) ÷ 1,000
  // ใช้ค่าจากแถว Setting โดยตรง เพราะ emission factor ไม่ได้อยู่ในสูตรของ calculator
  const co2ReductionTonsPerYear = round(
    (result.production.year1ProductionKwh * setting.co2FactorKgPerKwh) / KG_PER_TON,
    2,
  );

  const snapshot: CalculationSnapshot = {
    version: 1,
    calculatedAt: new Date().toISOString(),
    inputs: {
      monthlyAverageKwh: round(monthlyAverageKwh, 2),
      billMonths: project.bills.length,
      monthlyBillDemandKw,
      panelCode: project.panel!.code,
      panelWatt,
      inverterCode: project.inverter!.code,
      inverterAcKw,
      inverterCount,
      co2FactorKgPerKwh: setting.co2FactorKgPerKwh,
      settings,
    },
    sizing: result.sizing,
    panels: result.panels,
    production: result.production,
    savings: result.savings,
    epc: result.epc,
    ppa: result.ppa,
    co2ReductionTonsPerYear,
    warnings: result.warnings,
  };

  return {
    projectId: project.id,
    projectCode: project.code,
    result,
    snapshot,
  };
}

/**
 * คำนวณและบันทึกผลลง Project
 *
 * - เขียนคอลัมน์สรุปที่หน้ารายการต้องใช้ (panelCount, systemKwp, dcAcRatio, annualSavingBaht ฯลฯ)
 * - เก็บรายละเอียดทั้งหมดไว้ใน `calculationSnapshot` (JSON) เพื่อให้ย้อนดูได้ว่าใช้ค่า Setting ใด
 * - เลื่อนสถานะเป็น CALCULATED เฉพาะโครงการที่ยังไม่เคยออกใบเสนอราคา (ไม่ downgrade สถานะที่ไปแล้ว)
 */
export async function recalculateProject(projectId: string): Promise<ProjectCalculationResult> {
  const calculation = await calculateProject(projectId);
  const { result, snapshot } = calculation;

  // สถานะที่จะเลื่อน: เฉพาะ DRAFT / DATA_READY เท่านั้นที่ไปเป็น CALCULATED
  const current = await prisma.project.findUnique({
    where: { id: projectId },
    select: { status: true },
  });

  const nextStatus =
    current && (current.status === "DRAFT" || current.status === "DATA_READY")
      ? "CALCULATED"
      : current?.status;

  await prisma.project.update({
    where: { id: projectId },
    data: {
      panelCount: result.panels.panelCount,
      systemKwp: round(result.panels.actualKwp, 2),
      dcAcRatio: round(result.panels.dcAcRatio, 4),
      calculatedAt: new Date(snapshot.calculatedAt),
      annualProductionKwh: round(result.production.year1ProductionKwh, 2),
      annualSavingBaht: result.savings.totalSavingBaht,
      paybackYears: result.epc.paybackYears,
      co2ReductionTonsPerYear: snapshot.co2ReductionTonsPerYear,
      calculationSnapshot: snapshot as unknown as Prisma.InputJsonValue,
      status: nextStatus,
    },
  });

  return calculation;
}
