import type { Setting } from "@/generated/prisma/client";
import { DEFAULT_SETTINGS, SETTINGS_ID } from "@/features/settings/defaults";
import type { SolarSettingsUpdateInput } from "@/features/settings/schemas";
import {
  CALCULATOR_SETTING_KEYS,
  type CalculatorSettingKey,
  type SolarSettingsDto,
} from "@/features/settings/types";
import { prisma } from "@/lib/prisma";

/**
 * Data-access layer ของ Setting (singleton)
 *
 * - ถ้ายังไม่มีแถว Setting จะสร้างจาก DEFAULT_SETTINGS ให้อัตโนมัติ (self-heal)
 * - GET/PUT ของ API แตะเฉพาะ 22 ค่าที่สูตรคำนวณใช้ ไม่ทับข้อมูลบริษัท/ใบเสนอราคา
 */

type CalculatorValues = Record<CalculatorSettingKey, number>;

/** ดึงเฉพาะ 22 ค่าของสูตรออกจากแหล่งข้อมูล (Setting row หรือ DEFAULT_SETTINGS) */
function pickCalculatorValues(source: Setting | typeof DEFAULT_SETTINGS): CalculatorValues {
  const values = {} as CalculatorValues;

  for (const key of CALCULATOR_SETTING_KEYS) {
    values[key] = Number(source[key]);
  }

  return values;
}

function toDto(row: Setting): SolarSettingsDto {
  return {
    ...pickCalculatorValues(row),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** คืนแถว Setting (สร้างด้วยค่า default ถ้ายังไม่มี) */
async function ensureSettingsRow(): Promise<Setting> {
  const existing = await prisma.setting.findUnique({ where: { id: SETTINGS_ID } });
  if (existing) return existing;

  return prisma.setting.create({
    data: { id: SETTINGS_ID, ...DEFAULT_SETTINGS },
  });
}

export async function getSolarSettings(): Promise<SolarSettingsDto> {
  return toDto(await ensureSettingsRow());
}

export async function updateSolarSettings(
  input: SolarSettingsUpdateInput,
): Promise<SolarSettingsDto> {
  await ensureSettingsRow();

  const data = {} as CalculatorValues;
  for (const key of CALCULATOR_SETTING_KEYS) {
    data[key] = input[key];
  }

  const updated = await prisma.setting.update({ where: { id: SETTINGS_ID }, data });

  return toDto(updated);
}

/** คืนค่าเริ่มต้นเฉพาะ 22 ค่าของสูตร (ไม่แตะข้อมูลบริษัท/ใบเสนอราคา) */
export async function resetSolarSettings(): Promise<SolarSettingsDto> {
  await ensureSettingsRow();

  const updated = await prisma.setting.update({
    where: { id: SETTINGS_ID },
    data: pickCalculatorValues(DEFAULT_SETTINGS),
  });

  return toDto(updated);
}
