import "dotenv/config";

import { GET as equipmentGet, POST as equipmentPost } from "../src/app/api/equipment/route";
import {
  DELETE as equipmentDelete,
  PUT as equipmentPut,
} from "../src/app/api/equipment/[id]/route";
import { GET as settingsGet, PUT as settingsPut } from "../src/app/api/settings/route";
import { POST as settingsReset } from "../src/app/api/settings/reset/route";
import { GET as projectsGet, POST as projectsPost } from "../src/app/api/projects/route";
import {
  DELETE as projectDelete,
  GET as projectGet,
  PUT as projectPut,
} from "../src/app/api/projects/[id]/route";
import { PUT as projectEquipmentPut } from "../src/app/api/projects/[id]/equipment/route";
import { prisma } from "../src/lib/prisma";
import { getQuotationData } from "../src/features/quotation/service";

/**
 * Smoke test ของ REST API (เรียก route handler ตรง ๆ ไม่ต้องเปิด server)
 *
 *   npm run test:api
 *
 * ⚠️ เขียนข้อมูลลงฐานข้อมูล dev จริง — สร้าง/ลบอุปกรณ์ทดสอบ (รหัสขึ้นต้น P-SMOKE)
 *    และคืนค่า Setting กลับเป็น default ตอนจบ
 */

const BASE = "http://localhost:3000";
const TEST_CODE = "P-SMOKE-1";

let failures = 0;

function check(label: string, condition: boolean, detail?: unknown) {
  if (condition) {
    console.log(`  ✓ ${label}`);
  } else {
    failures += 1;
    console.log(`  ✗ ${label}`, detail ?? "");
  }
}

function jsonRequest(path: string, method: string, body?: unknown) {
  return new Request(`${BASE}${path}`, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function read(response: Response): Promise<Record<string, unknown>> {
  return (await response.json()) as Record<string, unknown>;
}

const payload = {
  category: "PANEL" as const,
  code: TEST_CODE,
  brand: "SmokeBrand",
  model: "SM-500M",
  wp: 500,
  areaM2: 2.4,
  priceBaht: 2800,
  isDefault: false,
  isActive: true,
};

// ── Equipment: อ่าน ─────────────────────────────────────────────────────────
console.log("GET /api/equipment");
const listResponse = await equipmentGet(new Request(`${BASE}/api/equipment?includeInactive=true`));
const listBody = (await read(listResponse)) as { data: unknown[] };
check("200 + คืนรายการ", listResponse.status === 200 && Array.isArray(listBody.data));

const panelResponse = await equipmentGet(new Request(`${BASE}/api/equipment?category=PANEL`));
const panelBody = (await read(panelResponse)) as { data: { category: string }[] };
check(
  "กรองตาม category ได้",
  panelBody.data.every((item) => item.category === "PANEL"),
  panelBody.data,
);

const badCategory = await equipmentGet(new Request(`${BASE}/api/equipment?category=BAD`));
check("category ผิด → 400", badCategory.status === 400);

// ── Equipment: สร้าง + validation ───────────────────────────────────────────
console.log("POST /api/equipment");
const createResponse = await equipmentPost(jsonRequest("/api/equipment", "POST", payload));
const created = (await read(createResponse)) as { data?: { id: string; priceBaht: number } };
check("201 + สร้างสำเร็จ", createResponse.status === 201 && Boolean(created.data?.id), created);
check("Decimal ถูกแปลงเป็น number", created.data?.priceBaht === 2800, created.data);

const negativePrice = (await read(
  await equipmentPost(jsonRequest("/api/equipment", "POST", { ...payload, code: "P-SMOKE-NEG", priceBaht: -1 })),
)) as { error?: { fieldErrors?: Record<string, string[]> } };
check(
  "ราคาติดลบ → 422 + fieldErrors.priceBaht",
  Boolean(negativePrice.error?.fieldErrors?.priceBaht?.[0]),
  negativePrice,
);

const negativeWp = (await read(
  await equipmentPost(jsonRequest("/api/equipment", "POST", { ...payload, code: "P-SMOKE-NEG2", wp: -5 })),
)) as { error?: { fieldErrors?: Record<string, string[]> } };
check("กำลังวัตต์ติดลบ → 422 + fieldErrors.wp", Boolean(negativeWp.error?.fieldErrors?.wp?.[0]));

const duplicate = await equipmentPost(
  jsonRequest("/api/equipment", "POST", { ...payload, model: "SM-OTHER" }),
);
check("รหัสซ้ำ → 409", duplicate.status === 409);

// ── Equipment: แก้ไข/ลบ ────────────────────────────────────────────────────
const id = created.data!.id;

console.log("PUT/DELETE /api/equipment/[id]");
const updateResponse = await equipmentPut(
  jsonRequest(`/api/equipment/${id}`, "PUT", { ...payload, priceBaht: 3100 }),
  { params: Promise.resolve({ id }) },
);
const updated = (await read(updateResponse)) as { data?: { priceBaht: number } };
check("200 + ราคาใหม่", updateResponse.status === 200 && updated.data?.priceBaht === 3100, updated);

const invalidUpdate = await equipmentPut(
  jsonRequest(`/api/equipment/${id}`, "PUT", { ...payload, areaM2: -1 }),
  { params: Promise.resolve({ id }) },
);
check("แก้ไขค่าไม่ถูกต้อง → 422", invalidUpdate.status === 422);

const missingUpdate = await equipmentPut(jsonRequest("/api/equipment/none", "PUT", payload), {
  params: Promise.resolve({ id: "none" }),
});
check("id ไม่มีอยู่ → 404", missingUpdate.status === 404);

const usedPanel = await prisma.equipment.findFirst({ where: { code: "P-630" }, select: { id: true } });
if (usedPanel) {
  const inUse = await equipmentDelete(
    new Request(`${BASE}/api/equipment/${usedPanel.id}`, { method: "DELETE" }),
    { params: Promise.resolve({ id: usedPanel.id }) },
  );
  check("ลบอุปกรณ์ที่ถูกใช้ในโครงการ → 409", inUse.status === 409);
}

const deleteResponse = await equipmentDelete(
  new Request(`${BASE}/api/equipment/${id}`, { method: "DELETE" }),
  { params: Promise.resolve({ id }) },
);
check("ลบอุปกรณ์ทดสอบ → 200", deleteResponse.status === 200);

const leftovers = await prisma.equipment.count({ where: { code: { startsWith: "P-SMOKE" } } });
check("ไม่เหลือข้อมูลทดสอบ", leftovers === 0, leftovers);

// ── Projects ────────────────────────────────────────────────────────────────
console.log("GET/POST /api/projects");
const twelveBills = Array.from({ length: 12 }, (_, index) => ({
  period: `2025-${String(index + 1).padStart(2, "0")}`,
  peakKwh: 5000 + index * 100,
  offpeakKwh: 3000 + index * 50,
  demandKw: 50 + index,
}));

const projectPayload = {
  name: "โครงการทดสอบระบบ",
  customerName: "บริษัท ทดสอบ จำกัด",
  customerPhone: "02-000-0000",
  bills: twelveBills,
};

const projectListResponse = await projectsGet(new Request(`${BASE}/api/projects`));
check("200 + คืนรายการโครงการ", projectListResponse.status === 200);

const createProjectResponse = await projectsPost(
  jsonRequest("/api/projects", "POST", projectPayload),
);
const createdProject = (await read(createProjectResponse)) as {
  data?: { id: string; code: string; billCount: number; status: string; systemKwp: number | null };
};
check("201 + สร้างโครงการ", createProjectResponse.status === 201 && Boolean(createdProject.data?.id), createdProject);
check("เลขที่โครงการรูปแบบ SP-ปี พ.ศ.-running", /^SP-\d{4}-\d{4}$/.test(createdProject.data?.code ?? ""), createdProject.data?.code);
check("บันทึกบิลครบ 12 เดือน", createdProject.data?.billCount === 12, createdProject.data?.billCount);
check(
  "คำนวณอัตโนมัติหลังบันทึก",
  createdProject.data?.status === "CALCULATED" && createdProject.data?.systemKwp !== null,
  createdProject.data,
);

const projectId = createdProject.data!.id;

const projectDetailResponse = await projectGet(new Request(`${BASE}/api/projects/${projectId}`), {
  params: Promise.resolve({ id: projectId }),
});
const projectDetail = (await read(projectDetailResponse)) as { data?: { bills: unknown[] } };
check(
  "GET /api/projects/[id] + บิล 12 แถว",
  projectDetailResponse.status === 200 && projectDetail.data?.bills.length === 12,
  projectDetail.data?.bills.length,
);

const invalidProject = await projectsPost(
  jsonRequest("/api/projects", "POST", {
    ...projectPayload,
    bills: [{ period: "2025-01", peakKwh: -1, offpeakKwh: 10, demandKw: 1 }],
  }),
);
check("บิลติดลบ → 422", invalidProject.status === 422);

const updatedBills = twelveBills.map((bill) => ({ ...bill, peakKwh: bill.peakKwh + 500 }));
const updateProjectResponse = await projectPut(
  jsonRequest(`/api/projects/${projectId}`, "PUT", { ...projectPayload, name: "โครงการทดสอบ (แก้ไข)", bills: updatedBills }),
  { params: Promise.resolve({ id: projectId }) },
);
const updatedProject = (await read(updateProjectResponse)) as {
  data?: { name: string; billCount: number; bills: { peakKwh: number }[] };
};
check(
  "PUT อัปเดตชื่อ + แทนที่บิล",
  updateProjectResponse.status === 200 &&
    updatedProject.data?.name === "โครงการทดสอบ (แก้ไข)" &&
    updatedProject.data?.billCount === 12,
  updatedProject.data,
);
check("บิลถูกแทนที่จริง (peak +500)", updatedProject.data?.bills[0]?.peakKwh === 5500, updatedProject.data?.bills[0]);

console.log("PUT /api/projects/[id]/equipment");
const panelOption = await prisma.equipment.findFirst({ where: { code: "P-580" }, select: { id: true } });
const inverterOption = await prisma.equipment.findFirst({ where: { code: "I-50" }, select: { id: true } });

const equipmentResponse = await projectEquipmentPut(
  jsonRequest(`/api/projects/${projectId}/equipment`, "PUT", {
    panelId: panelOption!.id,
    inverterId: inverterOption!.id,
    inverterCount: 1,
  }),
  { params: Promise.resolve({ id: projectId }) },
);
const equipmentBody = (await read(equipmentResponse)) as {
  data?: { panelCode: string; inverterCode: string; dcAcRatio: number | null; panelCount: number | null };
};
check("200 + เปลี่ยนอุปกรณ์สำเร็จ", equipmentResponse.status === 200, equipmentBody);
check(
  "บันทึกแผง/อินเวอร์เตอร์ใหม่ถูกต้อง",
  equipmentBody.data?.panelCode === "P-580" && equipmentBody.data?.inverterCode === "I-50",
  equipmentBody.data,
);
check(
  "คำนวณ DC/AC ใหม่หลังเปลี่ยนอุปกรณ์",
  typeof equipmentBody.data?.dcAcRatio === "number" && (equipmentBody.data?.panelCount ?? 0) > 0,
  equipmentBody.data,
);

const invalidEquipment = await projectEquipmentPut(
  jsonRequest(`/api/projects/${projectId}/equipment`, "PUT", {
    panelId: "does-not-exist",
    inverterId: inverterOption!.id,
    inverterCount: 1,
  }),
  { params: Promise.resolve({ id: projectId }) },
);
check("อุปกรณ์ไม่มีอยู่ → 422", invalidEquipment.status === 422);

const wrongCategory = await projectEquipmentPut(
  jsonRequest(`/api/projects/${projectId}/equipment`, "PUT", {
    panelId: inverterOption!.id, // ส่งอินเวอร์เตอร์มาเป็นแผง
    inverterId: inverterOption!.id,
    inverterCount: 1,
  }),
  { params: Promise.resolve({ id: projectId }) },
);
check("เลือกผิดชนิดอุปกรณ์ → 422", wrongCategory.status === 422);

// ── Quotation (BOQ) — ใช้โครงการทดสอบที่ยังไม่ถูกลบ (ไม่พึ่งข้อมูล seed) ────
console.log("BOQ / ใบเสนอราคา");
const quotation = await getQuotationData(projectId);

check("BOQ มี 3 รายการ (แผง/อินเวอร์เตอร์/ติดตั้ง)", quotation.boq.length === 3, quotation.boq.length);
check(
  "ผลรวม BOQ = ราคาขาย EPC",
  Math.abs(quotation.subtotalBaht - quotation.epc.sellingPriceBaht) < 0.01,
  { subtotal: quotation.subtotalBaht, selling: quotation.epc.sellingPriceBaht },
);
check(
  "ค่าติดตั้ง = ราคาขาย − ค่าแผง − ค่าอินเวอร์เตอร์",
  Math.abs(
    quotation.boq[2].totalBaht -
      (quotation.epc.sellingPriceBaht - quotation.boq[0].totalBaht - quotation.boq[1].totalBaht),
  ) < 0.01,
  quotation.boq[2],
);
check(
  "VAT 7% + ยอดรวมสุทธิถูกต้อง",
  quotation.vatPct === 7 &&
    Math.abs(quotation.grandTotalBaht - (quotation.subtotalBaht + quotation.vatBaht)) < 0.01,
  { vat: quotation.vatBaht, grand: quotation.grandTotalBaht },
);
check("เลขที่เอกสารรูปแบบ QT-ปี-เลข", /^QT-\d{4}-\d{4}$/.test(quotation.documentNo), quotation.documentNo);
check("ชื่อบริษัทในเอกสารเป็น AES", quotation.company.name.includes("เออีเอส"), quotation.company.name);

const deleteProjectResponse = await projectDelete(
  new Request(`${BASE}/api/projects/${projectId}`, { method: "DELETE" }),
  { params: Promise.resolve({ id: projectId }) },
);
check("DELETE โครงการ → 200", deleteProjectResponse.status === 200);

const goneProject = await projectGet(new Request(`${BASE}/api/projects/${projectId}`), {
  params: Promise.resolve({ id: projectId }),
});
check("GET หลังลบ → 404", goneProject.status === 404);

const remainingBills = await prisma.monthlyBill.count({ where: { projectId } });
check("บิลถูกลบตาม (cascade)", remainingBills === 0, remainingBills);

// ── Settings ────────────────────────────────────────────────────────────────
console.log("GET/PUT /api/settings");
const settingsResponse = await settingsGet();
const settingsBody = (await read(settingsResponse)) as { data?: Record<string, number> };
const keys = Object.keys(settingsBody.data ?? {}).filter((key) => key !== "updatedAt");
check("200 + 22 ค่า", settingsResponse.status === 200 && keys.length === 22, keys.length);

const putResponse = await settingsPut(
  jsonRequest("/api/settings", "PUT", { ...settingsBody.data, peakEnergyRateBahtPerKwh: 4.5 }),
);
const putBody = (await read(putResponse)) as { data?: Record<string, number> };
check(
  "บันทึกค่าใหม่ได้",
  putResponse.status === 200 && putBody.data?.peakEnergyRateBahtPerKwh === 4.5,
  putBody.data?.peakEnergyRateBahtPerKwh,
);

const invalidOrder = await settingsPut(
  jsonRequest("/api/settings", "PUT", { ...settingsBody.data, offPeakEnergyRateBahtPerKwh: 99 }),
);
check("Off-Peak > Peak → 422", invalidOrder.status === 422);

const resetResponse = await settingsReset();
const resetBody = (await read(resetResponse)) as { data?: Record<string, number> };
check(
  "คืนค่าเริ่มต้นได้",
  resetResponse.status === 200 && resetBody.data?.peakEnergyRateBahtPerKwh === 4.1839,
  resetBody.data?.peakEnergyRateBahtPerKwh,
);

await prisma.$disconnect();

console.log(failures === 0 ? "\n✅ smoke test ผ่านทั้งหมด" : `\n❌ ล้มเหลว ${failures} รายการ`);
if (failures > 0) process.exitCode = 1;
