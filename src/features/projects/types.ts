/**
 * Type ที่ใช้ร่วมระหว่าง client และ server ของหน้า Projects
 */

export const PROJECT_STATUSES = [
  "DRAFT",
  "DATA_READY",
  "CALCULATED",
  "QUOTED",
  "WON",
  "LOST",
] as const;

export type ProjectStatusValue = (typeof PROJECT_STATUSES)[number];

export const PROJECT_STATUS_LABEL: Record<ProjectStatusValue, string> = {
  DRAFT: "ฉบับร่าง",
  DATA_READY: "ข้อมูลครบ",
  CALCULATED: "คำนวณแล้ว",
  QUOTED: "ออกใบเสนอราคา",
  WON: "ปิดการขาย",
  LOST: "ไม่ปิดการขาย",
};

export const PROJECT_STATUS_TONE: Record<
  ProjectStatusValue,
  "neutral" | "brand" | "success" | "warning" | "danger"
> = {
  DRAFT: "neutral",
  DATA_READY: "warning",
  CALCULATED: "brand",
  QUOTED: "brand",
  WON: "success",
  LOST: "danger",
};

/** แถวในหน้ารายการโครงการ */
export type ProjectListItem = {
  id: string;
  code: string;
  name: string;
  customerName: string;
  status: ProjectStatusValue;
  billCount: number;
  systemKwp: number | null;
  annualSavingBaht: number | null;
  paybackYears: number | null;
  updatedAt: string;
};

/** บิล 1 เดือนที่ API ส่งกลับ */
export type ProjectBillDto = {
  id: string;
  period: string;
  peakKwh: number;
  offpeakKwh: number;
  totalKwh: number;
  demandKw: number | null;
  amountBaht: number | null;
};

/** รายละเอียดโครงการ (หน้า /projects/[id]) */
export type ProjectDetail = ProjectListItem & {
  customerPhone: string | null;
  customerEmail: string | null;
  customerAddress: string | null;
  siteAddress: string | null;
  province: string | null;
  roofType: string | null;
  notes: string | null;
  panelCode: string | null;
  panelWatt: number | null;
  /** id ของแผงที่เลือก (ใช้ผูกกับ dropdown) */
  panelId: string | null;
  inverterCode: string | null;
  inverterKwAc: number | null;
  /** id ของอินเวอร์เตอร์ที่เลือก (ใช้ผูกกับ dropdown) */
  inverterId: string | null;
  inverterCount: number | null;
  panelCount: number | null;
  dcAcRatio: number | null;
  annualProductionKwh: number | null;
  co2ReductionTonsPerYear: number | null;
  calculatedAt: string | null;
  createdAt: string;
  bills: ProjectBillDto[];
  /** คำเตือนจากการคำนวณครั้งล่าสุด (เก็บใน calculationSnapshot) */
  calculationWarnings: string[];
};

/** ข้อมูลเริ่มต้นของฟอร์มแก้ไขโครงการ */
export type ProjectFormInitial = {
  id: string;
  name: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  notes: string;
  bills: Array<{
    period: string;
    peakKwh: number;
    offpeakKwh: number;
    demandKw: number | null;
  }>;
};
