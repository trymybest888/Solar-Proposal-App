import "dotenv/config";

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";

import { PrismaClient } from "../src/generated/prisma/client";
import { parseBillCsv, summarizeBills } from "../src/features/bills/csv";
import { catalogToEquipmentRows, equipmentCatalogSchema } from "../src/features/equipment/schemas";
import { DEFAULT_SETTINGS, SETTINGS_ID } from "../src/features/settings/defaults";

/**
 * Seed ข้อมูลตั้งต้นของ Solar Proposal App
 *
 *   npm run db:seed                            # เพิ่มข้อมูลที่ยังไม่มี (ไม่ทับค่าที่ผู้ใช้แก้ไว้)
 *   $env:SEED_FORCE="1"; npm run db:seed       # เขียนทับ Setting/Equipment ด้วยค่าจากไฟล์ seed
 *   $env:SEED_DEMO="1";  npm run db:seed       # เพิ่มโครงการตัวอย่าง + บิล 12 เดือน
 *
 * หรือรันตรง ๆ พร้อม argument ได้: npx tsx prisma/seed.ts --force --demo
 * หลักการ: idempotent — รันซ้ำได้กี่ครั้งก็ได้ ไม่สร้างข้อมูลซ้ำ
 */

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIR, "..");
const SEED_DATA_DIR = path.join(SCRIPT_DIR, "seed-data");

const DEMO_PROJECT_CODE = "SP-2026-0001";
/**
 * โครงการตัวอย่างใช้ I-40 (40 kW) เพื่อให้สอดคล้องกับขนาด ~41 kWp ที่สูตร sizing แนะนำ
 * (DC/AC ≈ 1.04 = ช่วงปกติ) — โครงการจริงให้ผู้ขายเลือกอุปกรณ์เองจากหน้าโครงการ
 */
const DEMO_INVERTER_CODE = "I-40";

const FORCE = process.env.SEED_FORCE === "1" || process.argv.includes("--force");
const WITH_DEMO = process.env.SEED_DEMO === "1" || process.argv.includes("--demo");

const databaseUrl = process.env.DATABASE_URL ?? "file:./prisma/dev.db";
const databasePath = path.resolve(process.cwd(), databaseUrl.replace(/^file:/, ""));

const prisma = new PrismaClient({
  adapter: new PrismaBetterSqlite3({ url: databaseUrl }),
});

const log = (message: string) => console.log(`[seed] ${message}`);
const warn = (message: string) => console.warn(`[seed] ⚠ ${message}`);

// ---------------------------------------------------------------------------
//  1) Setting — singleton row
// ---------------------------------------------------------------------------

async function seedSettings(): Promise<"created" | "updated" | "skipped"> {
  const existing = await prisma.setting.findUnique({
    where: { id: SETTINGS_ID },
    select: { id: true },
  });

  if (existing && !FORCE) {
    log("Setting: มีอยู่แล้ว — คงค่าที่แก้ไขไว้ (ใส่ --force เพื่อเขียนทับด้วยค่า default)");
    return "skipped";
  }

  await prisma.setting.upsert({
    where: { id: SETTINGS_ID },
    update: { ...DEFAULT_SETTINGS },
    create: { id: SETTINGS_ID, ...DEFAULT_SETTINGS },
  });

  if (existing) {
    log("Setting: เขียนทับด้วยค่า default แล้ว");
    return "updated";
  }

  log(`Setting: สร้างค่า default ${Object.keys(DEFAULT_SETTINGS).length} รายการ`);
  return "created";
}

// ---------------------------------------------------------------------------
//  2) Equipment — นำเข้าจาก prisma/seed-data/equipment.json
// ---------------------------------------------------------------------------

async function seedEquipment(): Promise<"created" | "updated" | "skipped"> {
  const filePath = path.join(SEED_DATA_DIR, "equipment.json");
  const raw = await readFile(filePath, "utf8");

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch (error) {
    throw new Error(`อ่าน ${path.basename(filePath)} ไม่ได้: ${(error as Error).message}`);
  }

  const parsed = equipmentCatalogSchema.safeParse(json);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("\n");
    throw new Error(`ข้อมูลใน ${path.basename(filePath)} ไม่ถูกต้อง:\n${details}`);
  }

  const rows = catalogToEquipmentRows(parsed.data);

  // 1 หมวดหมู่มี "ตัวเลือกตั้งต้น" ได้ไม่เกิน 1 รายการ (ฟอร์มสร้างโครงการ relies on this)
  for (const category of ["PANEL", "INVERTER"] as const) {
    const defaults = rows.filter((row) => row.category === category && row.isDefault);
    if (defaults.length > 1) {
      throw new Error(
        `${path.basename(filePath)}: ${category} ตั้ง default ไว้มากกว่า 1 รายการ (${defaults
          .map((row) => row.code)
          .join(", ")})`,
      );
    }
  }

  let created = 0;
  let updated = 0;
  let skipped = 0;

  await prisma.$transaction(async (tx) => {
    for (const row of rows) {
      const found = await tx.equipment.findUnique({ where: { code: row.code }, select: { id: true } });

      if (!found) {
        await tx.equipment.create({ data: row });
        created += 1;
        continue;
      }

      if (FORCE) {
        await tx.equipment.update({ where: { code: row.code }, data: row });
        updated += 1;
      } else {
        skipped += 1;
      }
    }

    // กันข้อมูลค้าง: ให้เหลือ default เพียงตัวเดียวต่อหมวดหมู่
    for (const category of ["PANEL", "INVERTER"] as const) {
      const defaultRow = rows.find((row) => row.category === category && row.isDefault);
      if (!defaultRow) continue;

      await tx.equipment.updateMany({
        where: { category, isDefault: true, code: { not: defaultRow.code } },
        data: { isDefault: false },
      });
    }
  });

  log(
    `Equipment: ${rows.length} รายการจาก equipment.json (สร้างใหม่ ${created}, อัปเดต ${updated}, คงเดิม ${skipped})`,
  );

  if (created === 0 && updated === 0) return "skipped";
  return updated > 0 ? "updated" : "created";
}

// ---------------------------------------------------------------------------
//  3) โครงการตัวอย่าง + บิล 12 เดือน (optional, ใช้ --demo)
// ---------------------------------------------------------------------------

async function seedDemoProject(): Promise<"created" | "skipped"> {
  const existing = await prisma.project.findUnique({
    where: { code: DEMO_PROJECT_CODE },
    select: { id: true },
  });

  if (existing) {
    log(`โครงการตัวอย่าง ${DEMO_PROJECT_CODE}: มีอยู่แล้ว — ข้าม`);
    return "skipped";
  }

  const csvText = await readFile(path.join(SEED_DATA_DIR, "bills.example.csv"), "utf8");
  const result = parseBillCsv(csvText);

  if (!result.ok) {
    const details = result.errors
      .map((issue) => `  - บรรทัด ${issue.row}: ${issue.message}`)
      .join("\n");
    throw new Error(`bills.example.csv ไม่ผ่านการตรวจสอบ:\n${details}`);
  }

  for (const issue of result.warnings) {
    warn(`bills.example.csv บรรทัด ${issue.row}: ${issue.message}`);
  }

  const panel = await prisma.equipment.findFirst({
    where: { category: "PANEL", isActive: true },
    orderBy: [{ isDefault: "desc" }, { wp: "desc" }],
  });

  const inverter =
    (await prisma.equipment.findFirst({
      where: { code: DEMO_INVERTER_CODE, category: "INVERTER" },
    })) ??
    (await prisma.equipment.findFirst({
      where: { category: "INVERTER", isActive: true },
      orderBy: [{ isDefault: "desc" }, { kwAc: "desc" }],
    }));

  const summary = summarizeBills(result.bills);

  const project = await prisma.project.create({
    data: {
      code: DEMO_PROJECT_CODE,
      name: "โซลาร์รูฟท็อป โรงงานตัวอย่าง จ.ระยอง",
      customerName: "บริษัท ตัวอย่างอุตสาหกรรม จำกัด",
      customerPhone: "038-000-000",
      customerEmail: "purchase@example.co.th",
      customerAddress: "199 หมู่ 5 นิคมอุตสาหกรรมตัวอย่าง ต.มาบตาพุด อ.เมืองระยอง จ.ระยอง 21150",
      siteAddress: "โรงงาน 2 อาคารผลิต 1 (หลังคาเมทัลชีท)",
      province: "ระยอง",
      roofType: "METAL_SHEET",
      availableRoofAreaM2: 1200,
      status: "DATA_READY",
      commercialModel: "EPC",
      notes: "ข้อมูลตัวอย่างสำหรับพัฒนา UI — บิลค่าไฟ 12 เดือน ปี 2026",
      panelId: panel?.id ?? null,
      inverterId: inverter?.id ?? null,
      inverterCount: 1,
      bills: {
        create: result.bills.map((bill) => ({
          period: bill.period,
          peakKwh: bill.peakKwh,
          offpeakKwh: bill.offpeakKwh,
          totalKwh: bill.totalKwh,
          demandKw: bill.demandKw,
          amountBaht: bill.amountBaht,
          source: "CSV_IMPORT",
          importedAt: new Date(),
        })),
      },
    },
  });

  log(
    `โครงการตัวอย่าง ${project.code}: ${result.bills.length} เดือน, ` +
      `${summary.totalKwh.toLocaleString("th-TH")} kWh, ` +
      `ค่าไฟเฉลี่ย ${summary.averageRateBahtPerKwh?.toFixed(4) ?? "-"} บาท/kWh`,
  );

  return "created";
}

// ---------------------------------------------------------------------------
//  Main
// ---------------------------------------------------------------------------

async function main() {
  log(`เริ่มทำงาน (cwd: ${process.cwd()})`);
  log(`database: ${databasePath}`);

  await seedSettings();
  await seedEquipment();

  if (WITH_DEMO) {
    await seedDemoProject();
  } else {
    log("โครงการตัวอย่าง: ข้าม (ใส่ --demo ถ้าต้องการข้อมูลตัวอย่าง)");
  }

  const [settings, panels, inverters, projects, bills] = await Promise.all([
    prisma.setting.count(),
    prisma.equipment.count({ where: { category: "PANEL" } }),
    prisma.equipment.count({ where: { category: "INVERTER" } }),
    prisma.project.count(),
    prisma.monthlyBill.count(),
  ]);

  log("สรุปฐานข้อมูล — " + `settings: ${settings}, panels: ${panels}, inverters: ${inverters}, projects: ${projects}, bills: ${bills}`);
  log(`ไฟล์ข้อมูลตั้งต้น: ${path.relative(PROJECT_ROOT, SEED_DATA_DIR)}`);
  log("เสร็จสิ้น");
}

main()
  .catch((error: unknown) => {
    console.error("[seed] ❌ ล้มเหลว:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
