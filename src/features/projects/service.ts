import { Prisma } from "@/generated/prisma/client";
import { CalculationError, recalculateProject } from "@/features/calculation/service";
import { DEFAULT_SETTINGS, SETTINGS_ID } from "@/features/settings/defaults";
import { calculateSystemSizing, toSolarSettings } from "@/lib/solarCalculator";
import { ApiError } from "@/lib/api";
import { prisma } from "@/lib/prisma";

import type { ProjectEquipmentInput, ProjectInput } from "./schemas";
import type {
  ProjectBillDto,
  ProjectDetail,
  ProjectFormInitial,
  ProjectListItem,
  ProjectStatusValue,
} from "./types";

/**
 * Data-access layer ของ Project + MonthlyBill
 *
 * กฎสำคัญ
 *  - เลขที่โครงการสร้างอัตโนมัติ `SP-{ปี พ.ศ.}-{running}` และ unique ที่ DB
 *  - บิลถูก "แทนที่ทั้งชุด" ทุกครั้งที่บันทึก (1 โครงการ = 1 แถวต่อเดือน)
 *  - หลังบันทึกจะคำนวณผลให้อัตโนมัติ (best-effort) ถ้าข้อมูลอุปกรณ์ยังไม่พร้อม
 *    จะไม่ทำให้การบันทึกล้มเหลว แต่สถานะจะยังไม่เป็น CALCULATED
 *  - ถ้าคำนวณไม่สำเร็จ ผลคำนวณเดิมจะถูกล้าง เพื่อไม่ให้แสดงผลลัพธ์ที่ค้างจากข้อมูลเก่า
 */

const round2 = (value: number) => Math.round(value * 100) / 100;

type ProjectWithCount = {
  id: string;
  code: string;
  name: string;
  customerName: string;
  status: string;
  systemKwp: number | null;
  annualSavingBaht: { toString(): string } | null;
  paybackYears: number | null;
  updatedAt: Date;
  _count: { bills: number };
};

function toListItem(row: ProjectWithCount): ProjectListItem {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    customerName: row.customerName,
    status: row.status as ProjectStatusValue,
    billCount: row._count.bills,
    systemKwp: row.systemKwp,
    annualSavingBaht: row.annualSavingBaht === null ? null : Number(row.annualSavingBaht),
    paybackYears: row.paybackYears,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toBillDto(row: {
  id: string;
  period: string;
  peakKwh: number;
  offpeakKwh: number;
  totalKwh: number;
  demandKw: number | null;
  amountBaht: { toString(): string } | null;
}): ProjectBillDto {
  return {
    id: row.id,
    period: row.period,
    peakKwh: row.peakKwh,
    offpeakKwh: row.offpeakKwh,
    totalKwh: row.totalKwh,
    demandKw: row.demandKw,
    amountBaht: row.amountBaht === null ? null : Number(row.amountBaht),
  };
}

function readWarnings(snapshot: Prisma.JsonValue | null): string[] {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return [];
  const warnings = (snapshot as { warnings?: unknown }).warnings;
  return Array.isArray(warnings) ? warnings.filter((item): item is string => typeof item === "string") : [];
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

/** แปลงฟิลด์ว่างจากฟอร์มเป็น null ก่อนเขียน DB */
function emptyToNull(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/** SP-{ปี พ.ศ.}-{running 4 หลัก} — ดูค่าล่าสุดแล้วบวกหนึ่ง */
async function generateProjectCode(): Promise<string> {
  const buddhistYear = new Date().getFullYear() + 543;
  const prefix = `SP-${buddhistYear}-`;

  const latest = await prisma.project.findFirst({
    where: { code: { startsWith: prefix } },
    orderBy: { code: "desc" },
    select: { code: true },
  });

  const latestSequence = latest ? Number.parseInt(latest.code.slice(prefix.length), 10) : 0;
  const nextSequence = Number.isFinite(latestSequence) ? latestSequence + 1 : 1;

  return `${prefix}${String(nextSequence).padStart(4, "0")}`;
}

/**
 * เลือกอุปกรณ์ตั้งต้นให้โครงการใหม่อัตโนมัติ
 * - แผง: ตัวที่ isDefault (ถ้าไม่มีใช้กำลังสูงสุด)
 * - อินเวอร์เตอร์: เลือก "รุ่น × จำนวน" ที่ทำให้ DC/AC ใกล้ค่า dcAcRatioTarget ที่สุด
 *   (ถ้าเป้าหมายสูงกว่าอินเวอร์เตอร์ 1 ตัว จะใช้หลายตัวขนาน)
 */
async function pickDefaultEquipment(systemKw: number, targetRatio: number) {
  const [panel, inverters] = await Promise.all([
    prisma.equipment.findFirst({
      where: { category: "PANEL", isActive: true },
      orderBy: [{ isDefault: "desc" }, { wp: "desc" }],
    }),
    prisma.equipment.findMany({
      where: { category: "INVERTER", isActive: true },
      orderBy: { kwAc: "asc" },
    }),
  ]);

  // เป้าหมาย DC/AC ส่งเข้ามาจาก Setting (ไม่ hardcode)
  let best: { inverter: (typeof inverters)[number]; count: number } | null = null;
  let bestDiff = Number.POSITIVE_INFINITY;

  for (const inverter of inverters) {
    if (!inverter.kwAc || inverter.kwAc <= 0) continue;

    const count = Math.max(1, Math.round(systemKw / (inverter.kwAc * targetRatio)));
    const ratio = systemKw / (inverter.kwAc * count);
    const diff = Math.abs(ratio - targetRatio);

    // เลือกตัวที่ ratio ใกล้เป้าหมายที่สุด; ถ้าใกล้พอกันให้เลือกจำนวนตัวน้อยกว่า
    if (diff < bestDiff - 1e-9 || (Math.abs(diff - bestDiff) < 1e-9 && best && count < best.count)) {
      best = { inverter, count };
      bestDiff = diff;
    }
  }

  return {
    panelId: panel?.id ?? null,
    inverterId: best?.inverter.id ?? null,
    inverterCount: best?.count ?? null,
  };
}

async function getDefaultEquipmentForBills(bills: ProjectInput["bills"]) {
  const totalKwh = bills.reduce((sum, bill) => sum + bill.peakKwh + bill.offpeakKwh, 0);
  const monthlyAverageKwh = totalKwh / bills.length;

  const setting = await prisma.setting.findUnique({ where: { id: SETTINGS_ID } });
  const settings = toSolarSettings(setting ?? DEFAULT_SETTINGS);
  const sizing = calculateSystemSizing(monthlyAverageKwh, settings);

  // ใช้ dcAcRatioTarget จากแถว Setting โดยตรง (ฟิลด์นี้ไม่ได้อยู่ในสัญญาของ calculator)
  const targetRatio = setting?.dcAcRatioTarget ?? DEFAULT_SETTINGS.dcAcRatioTarget;

  return pickDefaultEquipment(sizing.systemKw, targetRatio);
}

/** สร้าง/แทนที่บิลทั้งชุดของโครงการ (คงยอดเงินเดิมไว้ถ้าเดือนนั้นมียอดอยู่แล้ว) */
function billsCreateData(
  bills: ProjectInput["bills"],
  previousAmounts?: Map<string, number | null>,
) {
  return bills.map((bill) => ({
    period: bill.period,
    peakKwh: bill.peakKwh,
    offpeakKwh: bill.offpeakKwh,
    totalKwh: round2(bill.peakKwh + bill.offpeakKwh),
    demandKw: bill.demandKw ?? null,
    // ฟอร์มย่อไม่ได้แก้ยอดเงิน — ถ้าเดือนเดิมมียอดอยู่แล้วให้คงไว้ ไม่งั้นเป็น null
    amountBaht: previousAmounts?.get(bill.period) ?? null,
  }));
}

/** ล้างผลคำนวณเดิม (ใช้เมื่อข้อมูลเปลี่ยนแล้วคำนวณใหม่ไม่สำเร็จ) */
async function clearCalculation(projectId: string): Promise<void> {
  await prisma.project.update({
    where: { id: projectId },
    data: {
      calculatedAt: null,
      calculationSnapshot: Prisma.DbNull,
      panelCount: null,
      systemKwp: null,
      dcAcRatio: null,
      annualProductionKwh: null,
      annualSavingBaht: null,
      paybackYears: null,
      co2ReductionTonsPerYear: null,
      status: "DATA_READY",
    },
  });
}

/** คำนวณผลให้อัตโนมัติ — ถ้าข้อมูลอุปกรณ์ยังไม่พร้อมให้ข้ามอย่างเงียบ ๆ */
async function tryRecalculate(projectId: string): Promise<void> {
  try {
    await recalculateProject(projectId);
  } catch (error) {
    if (error instanceof CalculationError) {
      await clearCalculation(projectId);
      return;
    }
    throw error;
  }
}

// ---------------------------------------------------------------------------
//  CRUD
// ---------------------------------------------------------------------------

export async function listProjects(filters: { search?: string; status?: ProjectStatusValue } = {}) {
  const { search, status } = filters;

  const where: Prisma.ProjectWhereInput = {};
  if (status) where.status = status;

  const term = search?.trim();
  if (term) {
    where.OR = [
      { code: { contains: term } },
      { name: { contains: term } },
      { customerName: { contains: term } },
    ];
  }

  const rows = await prisma.project.findMany({
    where,
    orderBy: { updatedAt: "desc" },
    include: { _count: { select: { bills: true } } },
  });

  return rows.map(toListItem);
}

export async function getProject(id: string): Promise<ProjectDetail> {
  const row = await prisma.project.findUnique({
    where: { id },
    include: {
      bills: { orderBy: { period: "asc" } },
      panel: true,
      inverter: true,
      _count: { select: { bills: true } },
    },
  });

  if (!row) {
    throw new ApiError(404, "ไม่พบโครงการที่ต้องการ", "NOT_FOUND");
  }

  return {
    ...toListItem(row),
    customerPhone: row.customerPhone,
    customerEmail: row.customerEmail,
    customerAddress: row.customerAddress,
    siteAddress: row.siteAddress,
    province: row.province,
    roofType: row.roofType,
    notes: row.notes,
    panelCode: row.panel?.code ?? null,
    panelWatt: row.panel?.wp ?? null,
    panelId: row.panelId,
    inverterCode: row.inverter?.code ?? null,
    inverterKwAc: row.inverter?.kwAc ?? null,
    inverterId: row.inverterId,
    inverterCount: row.inverterCount,
    panelCount: row.panelCount,
    dcAcRatio: row.dcAcRatio,
    annualProductionKwh: row.annualProductionKwh,
    co2ReductionTonsPerYear: row.co2ReductionTonsPerYear,
    calculatedAt: row.calculatedAt === null ? null : row.calculatedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    bills: row.bills.map(toBillDto),
    calculationWarnings: readWarnings(row.calculationSnapshot),
  };
}

/** ข้อมูลสำหรับฟอร์มแก้ไข (เฉพาะฟิลด์ที่ฟอร์มใช้) */
export async function getProjectFormInitial(id: string): Promise<ProjectFormInitial> {
  const project = await prisma.project.findUnique({
    where: { id },
    include: { bills: { orderBy: { period: "asc" } } },
  });

  if (!project) {
    throw new ApiError(404, "ไม่พบโครงการที่ต้องการ", "NOT_FOUND");
  }

  return {
    id: project.id,
    name: project.name,
    customerName: project.customerName,
    customerPhone: project.customerPhone ?? "",
    customerEmail: project.customerEmail ?? "",
    notes: project.notes ?? "",
    bills: project.bills.map((bill) => ({
      period: bill.period,
      peakKwh: bill.peakKwh,
      offpeakKwh: bill.offpeakKwh,
      demandKw: bill.demandKw,
    })),
  };
}

export async function createProject(input: ProjectInput): Promise<ProjectDetail> {
  const equipment = await getDefaultEquipmentForBills(input.bills);

  let createdId: string | null = null;

  // เลขที่โครงการอาจชนกันได้ถ้ามีการสร้างพร้อมกัน — ลองใหม่ไม่เกิน 5 ครั้ง
  for (let attempt = 0; attempt < 5 && !createdId; attempt += 1) {
    const code = await generateProjectCode();

    try {
      const created = await prisma.project.create({
        data: {
          code,
          name: input.name,
          customerName: input.customerName,
          customerPhone: emptyToNull(input.customerPhone),
          customerEmail: emptyToNull(input.customerEmail),
          customerAddress: emptyToNull(input.customerAddress),
          siteAddress: emptyToNull(input.siteAddress),
          province: emptyToNull(input.province),
          notes: emptyToNull(input.notes),
          status: "DATA_READY",
          commercialModel: "EPC",
          panelId: equipment.panelId,
          inverterId: equipment.inverterId,
          inverterCount: equipment.inverterCount,
          bills: { create: billsCreateData(input.bills) },
        },
        select: { id: true },
      });

      createdId = created.id;
    } catch (error) {
      if (isUniqueViolation(error) && attempt < 4) continue;
      throw error;
    }
  }

  if (!createdId) {
    throw new ApiError(500, "สร้างเลขที่โครงการไม่สำเร็จ กรุณาลองใหม่", "CODE_GENERATION_FAILED");
  }

  await tryRecalculate(createdId);

  return getProject(createdId);
}

export async function updateProject(id: string, input: ProjectInput): Promise<ProjectDetail> {
  const existing = await prisma.project.findUnique({ where: { id }, select: { id: true } });
  if (!existing) {
    throw new ApiError(404, "ไม่พบโครงการที่ต้องการแก้ไข", "NOT_FOUND");
  }

  await prisma.$transaction(async (tx) => {
    // เก็บยอดเงินเดิมไว้ก่อนลบบิล (ฟอร์มไม่ได้แก้ยอดเงิน แต่ไม่ควรทำให้ข้อมูลหาย)
    const previousBills = await tx.monthlyBill.findMany({
      where: { projectId: id },
      select: { period: true, amountBaht: true },
    });
    const previousAmounts = new Map(
      previousBills.map((bill) => [
        bill.period,
        bill.amountBaht === null ? null : Number(bill.amountBaht),
      ]),
    );

    await tx.project.update({
      where: { id },
      data: {
        name: input.name,
        customerName: input.customerName,
        customerPhone: emptyToNull(input.customerPhone),
        customerEmail: emptyToNull(input.customerEmail),
        customerAddress: emptyToNull(input.customerAddress),
        siteAddress: emptyToNull(input.siteAddress),
        province: emptyToNull(input.province),
        notes: emptyToNull(input.notes),
      },
    });

    // แทนที่บิลทั้งชุด (ง่ายและกันข้อมูลค้างเมื่อผู้ใช้ลบเดือนออก)
    await tx.monthlyBill.deleteMany({ where: { projectId: id } });
    await tx.monthlyBill.createMany({
      data: billsCreateData(input.bills, previousAmounts).map((bill) => ({
        ...bill,
        projectId: id,
      })),
    });
  });

  await tryRecalculate(id);

  return getProject(id);
}

export async function deleteProject(id: string): Promise<void> {
  const existing = await prisma.project.findUnique({ where: { id }, select: { id: true } });
  if (!existing) {
    throw new ApiError(404, "ไม่พบโครงการที่ต้องการลบ", "NOT_FOUND");
  }

  // บิลถูกลบตามด้วย onDelete: Cascade
  await prisma.project.delete({ where: { id } });
}

/** คำนวณใหม่ตามคำสั่งผู้ใช้ — ถ้าข้อมูลไม่พร้อมจะตอบ 422 พร้อมเหตุผล */
export async function recalculateProjectById(id: string): Promise<ProjectDetail> {
  const existing = await prisma.project.findUnique({ where: { id }, select: { id: true } });
  if (!existing) {
    throw new ApiError(404, "ไม่พบโครงการที่ต้องการคำนวณ", "NOT_FOUND");
  }

  try {
    await recalculateProject(id);
  } catch (error) {
    if (error instanceof CalculationError) {
      throw new ApiError(422, error.message, error.code);
    }
    throw error;
  }

  return getProject(id);
}

/**
 * บันทึกอุปกรณ์ที่เลือก (แผง / อินเวอร์เตอร์ / จำนวนตัว) ลงโครงการ
 *
 * - ตรวจว่าอุปกรณ์มีอยู่จริง ตรงชนิด และมีสเปกที่คำนวณได้ (wp / kwAc)
 * - เมื่อบันทึกแล้วคำนวณผลใหม่ทันที (strict: ถ้าคำนวณไม่ได้จะตอบ 422)
 */
export async function updateProjectEquipment(
  id: string,
  input: ProjectEquipmentInput,
): Promise<ProjectDetail> {
  const project = await prisma.project.findUnique({ where: { id }, select: { id: true } });
  if (!project) {
    throw new ApiError(404, "ไม่พบโครงการที่ต้องการแก้ไขอุปกรณ์", "NOT_FOUND");
  }

  const [panel, inverter] = await Promise.all([
    prisma.equipment.findUnique({ where: { id: input.panelId } }),
    prisma.equipment.findUnique({ where: { id: input.inverterId } }),
  ]);

  if (!panel || panel.category !== "PANEL") {
    throw new ApiError(422, "ไม่พบแผงโซลาร์ที่เลือก", "PANEL_NOT_FOUND", {
      panelId: ["ไม่พบแผงโซลาร์ที่เลือก"],
    });
  }
  if (!panel.wp) {
    throw new ApiError(422, `แผง ${panel.code} ไม่มีค่ากำลังไฟ (wp) — แก้ไขที่หน้าอุปกรณ์`, "PANEL_SPEC_MISSING", {
      panelId: ["แผงที่เลือกไม่มีค่ากำลังไฟ (wp)"],
    });
  }

  if (!inverter || inverter.category !== "INVERTER") {
    throw new ApiError(422, "ไม่พบอินเวอร์เตอร์ที่เลือก", "INVERTER_NOT_FOUND", {
      inverterId: ["ไม่พบอินเวอร์เตอร์ที่เลือก"],
    });
  }
  if (!inverter.kwAc) {
    throw new ApiError(
      422,
      `อินเวอร์เตอร์ ${inverter.code} ไม่มีค่ากำลัง AC (kwAc) — แก้ไขที่หน้าอุปกรณ์`,
      "INVERTER_SPEC_MISSING",
      { inverterId: ["อินเวอร์เตอร์ที่เลือกไม่มีค่ากำลัง AC (kwAc)"] },
    );
  }

  await prisma.project.update({
    where: { id },
    data: {
      panelId: panel.id,
      inverterId: inverter.id,
      inverterCount: input.inverterCount,
    },
  });

  try {
    await recalculateProject(id);
  } catch (error) {
    if (error instanceof CalculationError) {
      throw new ApiError(422, error.message, error.code);
    }
    throw error;
  }

  return getProject(id);
}
