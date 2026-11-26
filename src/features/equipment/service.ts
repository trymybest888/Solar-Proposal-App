import type { Prisma } from "@/generated/prisma/client";
import { ApiError } from "@/lib/api";
import { prisma } from "@/lib/prisma";

import type { EquipmentInput } from "./schemas";
import type { EquipmentCategoryValue, EquipmentListItem } from "./types";

/**
 * Data-access layer ของ Equipment (เรียกจาก API route เท่านั้น)
 *
 * กฎทางธุรกิจที่บังคับที่นี่:
 *  - รหัสอุปกรณ์ (code) และ ยี่ห้อ+รุ่น ต้องไม่ซ้ำ → 409 พร้อม fieldErrors
 *  - มี "ตัวเลือกเริ่มต้น" (isDefault) ได้เพียง 1 รายการต่อหมวด → set ตัวอื่นเป็น false ใน transaction
 *  - ลบไม่ได้ถ้าถูกใช้ในโครงการ → 409 แนะนำให้ปิดใช้งานแทน
 */

type EquipmentRow = {
  id: string;
  code: string;
  category: EquipmentCategoryValue;
  brand: string;
  model: string;
  wp: number | null;
  areaM2: number | null;
  kwAc: number | null;
  phases: number | null;
  priceBaht: { toString(): string };
  isDefault: boolean;
  isActive: boolean;
  datasheetUrl: string | null;
  note: string | null;
  updatedAt: Date;
};

function toDto(row: EquipmentRow): EquipmentListItem {
  return {
    id: row.id,
    code: row.code,
    category: row.category,
    brand: row.brand,
    model: row.model,
    wp: row.wp,
    areaM2: row.areaM2,
    kwAc: row.kwAc,
    phases: row.phases,
    // Decimal → number เพื่อให้ JSON ส่งออกได้ (การคำนวณเงินจริงใช้ Decimal ที่ชั้นอื่น)
    priceBaht: Number(row.priceBaht),
    isDefault: row.isDefault,
    isActive: row.isActive,
    datasheetUrl: row.datasheetUrl,
    note: row.note,
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** แปลง payload ที่ผ่าน Zod แล้ว → ข้อมูลที่ Prisma เขียนได้ (ฟิลด์เฉพาะชนิดถูก set เป็น null) */
function toWriteData(input: EquipmentInput) {
  const shared = {
    code: input.code,
    brand: input.brand,
    model: input.model,
    priceBaht: input.priceBaht,
    isDefault: input.isDefault,
    isActive: input.isActive,
    datasheetUrl: input.datasheetUrl?.trim() ? input.datasheetUrl.trim() : null,
    note: input.note?.trim() ? input.note.trim() : null,
  };

  if (input.category === "PANEL") {
    return {
      ...shared,
      category: "PANEL" as const,
      wp: input.wp,
      areaM2: input.areaM2,
      kwAc: null,
      phases: null,
    };
  }

  return {
    ...shared,
    category: "INVERTER" as const,
    wp: null,
    areaM2: null,
    kwAc: input.kwAc,
    phases: input.phases,
  };
}

/** ตรวจรหัส/รุ่นซ้ำก่อนเขียน เพื่อให้ได้ข้อความภาษาไทยที่ตรงกับฟิลด์ */
async function assertUnique(input: EquipmentInput, excludeId?: string): Promise<void> {
  const exclude = excludeId ? { NOT: { id: excludeId } } : {};

  const duplicateCode = await prisma.equipment.findFirst({
    where: { code: input.code, ...exclude },
    select: { id: true },
  });
  if (duplicateCode) {
    throw new ApiError(409, "รหัสอุปกรณ์นี้ถูกใช้แล้ว", "DUPLICATE_CODE", {
      code: ["รหัสอุปกรณ์นี้ถูกใช้แล้ว"],
    });
  }

  const duplicateModel = await prisma.equipment.findFirst({
    where: { brand: input.brand, model: input.model, ...exclude },
    select: { id: true },
  });
  if (duplicateModel) {
    throw new ApiError(409, "ยี่ห้อและรุ่นนี้มีอยู่ในระบบแล้ว", "DUPLICATE_MODEL", {
      brand: ["ยี่ห้อและรุ่นนี้มีอยู่ในระบบแล้ว"],
      model: ["ยี่ห้อและรุ่นนี้มีอยู่ในระบบแล้ว"],
    });
  }
}

export async function listEquipment(
  filters: {
    category?: EquipmentCategoryValue;
    includeInactive?: boolean;
    search?: string;
  } = {},
): Promise<EquipmentListItem[]> {
  const { category, includeInactive = false, search } = filters;

  const where: Prisma.EquipmentWhereInput = {};

  if (category) where.category = category;
  if (!includeInactive) where.isActive = true;

  const term = search?.trim();
  if (term) {
    where.OR = [
      { code: { contains: term } },
      { brand: { contains: term } },
      { model: { contains: term } },
    ];
  }

  const rows = await prisma.equipment.findMany({
    where,
    orderBy: [{ category: "asc" }, { isDefault: "desc" }, { brand: "asc" }, { code: "asc" }],
  });

  return rows.map(toDto);
}

export async function createEquipment(input: EquipmentInput): Promise<EquipmentListItem> {
  await assertUnique(input);
  const data = toWriteData(input);

  const created = await prisma.$transaction(async (tx) => {
    // 1 หมวดมี default ได้ตัวเดียว
    if (data.isDefault) {
      await tx.equipment.updateMany({
        where: { category: data.category, isDefault: true },
        data: { isDefault: false },
      });
    }

    return tx.equipment.create({ data });
  });

  return toDto(created);
}

export async function updateEquipment(
  id: string,
  input: EquipmentInput,
): Promise<EquipmentListItem> {
  const existing = await prisma.equipment.findUnique({ where: { id }, select: { id: true } });
  if (!existing) {
    throw new ApiError(404, "ไม่พบอุปกรณ์ที่ต้องการแก้ไข", "NOT_FOUND");
  }

  await assertUnique(input, id);
  const data = toWriteData(input);

  const updated = await prisma.$transaction(async (tx) => {
    if (data.isDefault) {
      await tx.equipment.updateMany({
        where: { category: data.category, isDefault: true, NOT: { id } },
        data: { isDefault: false },
      });
    }

    return tx.equipment.update({ where: { id }, data });
  });

  return toDto(updated);
}

export async function deleteEquipment(id: string): Promise<void> {
  const existing = await prisma.equipment.findUnique({
    where: { id },
    select: { id: true, code: true, category: true, isDefault: true },
  });
  if (!existing) {
    throw new ApiError(404, "ไม่พบอุปกรณ์ที่ต้องการลบ", "NOT_FOUND");
  }

  // ถูกอ้างอิงจากโครงการหรือไม่ (การลบจะทำให้ Project.panelId/inverterId กลายเป็น null)
  const usedInProjects = await prisma.project.count({
    where: { OR: [{ panelId: id }, { inverterId: id }] },
  });
  if (usedInProjects > 0) {
    throw new ApiError(
      409,
      `อุปกรณ์ ${existing.code} ถูกใช้ใน ${usedInProjects} โครงการ — ควรปิดใช้งาน (isActive) แทนการลบ`,
      "IN_USE",
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.equipment.delete({ where: { id } });

    // ถ้าลบตัวที่ตั้งเป็นค่าเริ่มต้น ให้เลื่อนรายการที่ยังใช้งานอยู่อันดับถัดไปขึ้นมาแทน
    // เพื่อไม่ให้หมวดนั้นไม่มีค่าเริ่มต้นเลย (ฟอร์มสร้างโครงการใช้ค่านี้)
    if (existing.isDefault) {
      const nextDefault = await tx.equipment.findFirst({
        where: { category: existing.category, isActive: true },
        orderBy: { code: "asc" },
        select: { id: true },
      });

      if (nextDefault) {
        await tx.equipment.update({ where: { id: nextDefault.id }, data: { isDefault: true } });
      }
    }
  });
}
