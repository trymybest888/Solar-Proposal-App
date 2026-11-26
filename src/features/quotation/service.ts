import { calculateProject } from "@/features/calculation/service";
import { SETTINGS_ID } from "@/features/settings/defaults";
import { ApiError } from "@/lib/api";
import { prisma } from "@/lib/prisma";

import type { QuotationData, QuotationLine } from "./types";

/**
 * ประกอบข้อมูลใบเสนอราคา (BOQ) จากผลคำนวณจริงของโครงการ
 *
 * หลักการคำนวณ BOQ
 *  - แผง: จำนวนแผง × ราคาต่อหน่วยจาก Equipment
 *  - อินเวอร์เตอร์: จำนวนตัว × ราคาต่อหน่วยจาก Equipment
 *  - ค่าติดตั้งและอุปกรณ์ประกอบ = "ราคาขาย EPC − ค่าแผง − ค่าอินเวอร์เตอร์"
 *    (เป็นตัวปรับให้ยอด BOQ ตรงกับราคาขายที่คำนวณจาก margin ในสูตร EPC)
 *  - ยอดก่อน VAT = ผลรวม BOQ, VAT = อัตราใน Setting, ยอดสุทธิ = ก่อน VAT + VAT
 *
 * หมายเหตุ: ฟังก์ชันนี้อ่านข้อมูลเท่านั้น ยังไม่บันทึกเลขที่/ยอดลง Project
 * (การ freeze เอกสารจะทำตอนกด "ออกเอกสาร" ในขั้นถัดไป)
 */

const round2 = (value: number) => Math.round(value * 100) / 100;

export async function getQuotationData(projectId: string): Promise<QuotationData> {
  // จะโยน CalculationError ถ้าข้อมูลยังไม่พร้อม (ไม่มีบิล/ยังไม่เลือกอุปกรณ์)
  const calculation = await calculateProject(projectId);
  const { result } = calculation;

  const [project, setting] = await Promise.all([
    prisma.project.findUnique({
      where: { id: projectId },
      include: { panel: true, inverter: true },
    }),
    prisma.setting.findUnique({ where: { id: SETTINGS_ID } }),
  ]);

  if (!project || !project.panel || !project.inverter || !setting) {
    throw new ApiError(422, "ข้อมูลโครงการไม่ครบสำหรับออกใบเสนอราคา", "QUOTATION_NOT_READY");
  }

  const panel = project.panel;
  const inverter = project.inverter;

  // ── BOQ ──────────────────────────────────────────────────────────────────
  const panelUnitPrice = Number(panel.priceBaht);
  const inverterUnitPrice = Number(inverter.priceBaht);

  const panelTotal = round2(result.panels.panelCount * panelUnitPrice);
  const inverterTotal = round2(result.panels.inverterCount * inverterUnitPrice);

  const sellingPrice = round2(result.epc.sellingPriceBaht);
  const installationDifference = round2(sellingPrice - panelTotal - inverterTotal);

  const warnings = [...calculation.snapshot.warnings];
  const installationClamped = installationDifference < 0;
  const installationBaht = installationClamped ? 0 : installationDifference;

  if (installationClamped) {
    warnings.push(
      "ต้นทุนอุปกรณ์สูงกว่าราคาขาย EPC — ค่าติดตั้งถูกปรับเป็น 0 และยอดรวมจะสูงกว่าราคาที่คำนวณจาก margin",
    );
  }

  const boq: QuotationLine[] = [
    {
      no: 1,
      title: "แผงโซลาร์เซลล์",
      detail: `${panel.brand} ${panel.model} · ${panel.wp ?? 0} Wp`,
      qty: result.panels.panelCount,
      unit: "แผง",
      unitPriceBaht: round2(panelUnitPrice),
      totalBaht: panelTotal,
    },
    {
      no: 2,
      title: "อินเวอร์เตอร์",
      detail: `${inverter.brand} ${inverter.model} · ${inverter.kwAc ?? 0} kW`,
      qty: result.panels.inverterCount,
      unit: "เครื่อง",
      unitPriceBaht: round2(inverterUnitPrice),
      totalBaht: inverterTotal,
    },
    {
      no: 3,
      title: "ค่าติดตั้งและอุปกรณ์ประกอบ",
      detail: "โครงยึดบนหลังคา, สายไฟ DC/AC, ตู้ไฟ/เบรกเกอร์, งานติดตั้งและทดสอบระบบ, ขนส่ง",
      qty: 1,
      unit: "งาน",
      unitPriceBaht: round2(installationBaht),
      totalBaht: round2(installationBaht),
    },
  ];

  const subtotalBaht = round2(boq.reduce((sum, line) => sum + line.totalBaht, 0));
  const vatPct = setting.vatPct;
  const vatBaht = round2((subtotalBaht * vatPct) / 100);
  const grandTotalBaht = round2(subtotalBaht + vatBaht);

  // ── เลขที่/วันที่ ─────────────────────────────────────────────────────────
  const issueDate = new Date();
  const validUntil = new Date(issueDate.getTime() + setting.quotationValidDays * 24 * 60 * 60 * 1000);

  const buddhistYear = issueDate.getFullYear() + 543;
  const runningNumber = project.code.split("-").at(-1) ?? "0001";
  const documentNo = `${setting.quotationPrefix}-${buddhistYear}-${runningNumber}`;

  // ผลประหยัดฝั่ง EPC ตลอดกรอบเวลาเดียวกับสัญญา PPA (ค่าใน years เป็นยอดก่อนหักส่วนลด)
  const lifetimeSavingBaht = round2(
    result.ppa.years.reduce((sum, year) => sum + year.totalSavingBaht, 0),
  );

  return {
    documentNo,
    issueDate: issueDate.toISOString(),
    validUntil: validUntil.toISOString(),

    company: {
      name: setting.companyName,
      taxId: setting.companyTaxId,
      address: setting.companyAddress,
      phone: setting.companyPhone,
      email: setting.companyEmail,
    },
    customer: {
      name: project.customerName,
      phone: project.customerPhone,
      email: project.customerEmail,
      address: project.customerAddress ?? project.siteAddress,
    },
    project: {
      code: project.code,
      name: project.name,
      siteAddress: project.siteAddress,
      province: project.province,
    },

    system: {
      kwp: round2(result.panels.actualKwp),
      panelCount: result.panels.panelCount,
      panelLabel: `${panel.brand} ${panel.model}`,
      inverterLabel: `${inverter.brand} ${inverter.model}`,
      inverterCount: result.panels.inverterCount,
      dcAcRatio: round2(result.panels.dcAcRatio * 100) / 100,
      year1ProductionKwh: round2(result.production.year1ProductionKwh),
    },

    boq,
    subtotalBaht,
    vatPct,
    vatBaht,
    grandTotalBaht,
    installationClamped,

    epc: {
      sellingPriceBaht: sellingPrice,
      paybackYears: result.epc.paybackYears,
      year1SavingBaht: round2(result.savings.totalSavingBaht),
      lifetimeSavingBaht,
    },

    degradationPct: calculation.snapshot.inputs.settings.annualDegradationPct,

    ppa: {
      termYears: result.ppa.termYears,
      discountPct: result.ppa.discountPct,
      customerSavingYear1Baht: result.ppa.customerSavingYear1Baht,
      customerSavingTotalBaht: result.ppa.customerSavingTotalBaht,
    },

    quotationTerms: setting.quotationTerms,
    withholdingTaxPct: setting.withholdingTaxPct,
    warnings,
  };
}
