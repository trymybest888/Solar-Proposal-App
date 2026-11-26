import Papa from "papaparse";
import { z } from "zod";

/**
 * ตัวแปลง/ตรวจสอบไฟล์ CSV บิลค่าไฟ
 *
 * คอลัมน์บังคับ: month, peak_kwh, offpeak_kwh
 * คอลัมน์เสริม:  total_kwh (ถ้าไม่ส่ง จะคำนวณจาก peak+offpeak), demand_kw, amount_baht
 *
 * รองรับทั้งไฟล์เต็ม 6 คอลัมน์ (ตามตัวอย่าง bills.example.csv) และไฟล์ย่อ 2–4 คอลัมน์
 * ที่ผู้ใช้กรอกจากฟอร์มสร้างโครงการ
 *
 * หลักการ: parse + validate แบบ "เก็บ error ทุกแถว" แล้วคืนผลลัพธ์ทั้งหมด
 * (ไม่ throw ตั้งแต่แถวแรก) เพื่อให้ UI แสดงตารางข้อผิดพลาดให้ผู้ใช้แก้ได้ทีเดียว
 */

export const REQUIRED_BILL_COLUMNS = ["month", "peak_kwh", "offpeak_kwh"] as const;
export const OPTIONAL_BILL_COLUMNS = ["total_kwh", "demand_kw", "amount_baht"] as const;
export const BILL_CSV_COLUMNS = [...REQUIRED_BILL_COLUMNS, ...OPTIONAL_BILL_COLUMNS] as const;

export type BillCsvColumn = (typeof BILL_CSV_COLUMNS)[number];

export type BillCsvIssue = {
  /** เลขบรรทัดในไฟล์จริง (บรรทัดที่ 1 = หัวตาราง) */
  row: number;
  field?: BillCsvColumn | "period";
  message: string;
  severity: "error" | "warning";
};

/** ข้อมูลบิลที่ผ่านการ normalize แล้ว พร้อมเขียนลงฐานข้อมูล */
export type ParsedBill = {
  period: string;
  peakKwh: number;
  offpeakKwh: number;
  totalKwh: number;
  demandKw: number | null;
  amountBaht: number | null;
};

export type BillCsvParseResult = {
  ok: boolean;
  bills: ParsedBill[];
  errors: BillCsvIssue[];
  warnings: BillCsvIssue[];
};

const MONTH_PATTERN = /^(\d{4})-(\d{1,2})$/;

/** ความคลาดเคลื่อนที่ยอมรับได้ระหว่าง total_kwh กับ peak+offpeak (สัดส่วน) */
const TOTAL_TOLERANCE_RATIO = 0.005;

const cellNumber = z
  .string()
  .transform((raw) => raw.replace(/[\s,\u00A0฿]/g, ""))
  .refine((cleaned) => cleaned === "" || !Number.isNaN(Number(cleaned)), {
    message: "ต้องเป็นตัวเลข",
  })
  .transform((cleaned) => (cleaned === "" ? null : Number(cleaned)));

function fail(result: BillCsvParseResult, issue: BillCsvIssue) {
  if (issue.severity === "error") result.errors.push(issue);
  else result.warnings.push(issue);
}

/** "2026-1" → "2026-01" (คืน null ถ้ารูปแบบผิด) */
export function normalizePeriod(raw: string): string | null {
  const match = MONTH_PATTERN.exec(raw.trim());
  if (!match) return null;
  const [, year, month] = match;
  const monthNumber = Number(month);
  if (monthNumber < 1 || monthNumber > 12) return null;
  return `${year}-${String(monthNumber).padStart(2, "0")}`;
}

export function parseBillCsv(csvText: string): BillCsvParseResult {
  const result: BillCsvParseResult = { ok: false, bills: [], errors: [], warnings: [] };
  const text = csvText.replace(/^\uFEFF/, "").trim();

  if (!text) {
    fail(result, { row: 0, message: "ไฟล์ว่างเปล่า", severity: "error" });
    return result;
  }

  const parsed = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (header) => header.trim().toLowerCase(),
  });

  for (const error of parsed.errors) {
    fail(result, {
      row: (error.row ?? 0) + 1,
      message: `อ่านไฟล์ไม่สำเร็จ: ${error.message}`,
      severity: "error",
    });
  }

  const headers = (parsed.meta.fields ?? []).map((field) => field.trim().toLowerCase());
  const missing = REQUIRED_BILL_COLUMNS.filter((column) => !headers.includes(column));
  if (missing.length > 0) {
    fail(result, {
      row: 1,
      message: `ขาดคอลัมน์: ${missing.join(", ")}`,
      severity: "error",
    });
    return result;
  }

  const seen = new Map<string, number>();

  parsed.data.forEach((rawRow, index) => {
    // +2 เพราะ index 0 = แถวข้อมูลแรก (บรรทัดที่ 2 ของไฟล์) และบรรทัดที่ 1 เป็นหัวตาราง
    const rowNumber = index + 2;
    const get = (column: BillCsvColumn): string => (rawRow[column] ?? "").toString();

    const period = normalizePeriod(get("month"));
    if (!period) {
      fail(result, {
        row: rowNumber,
        field: "month",
        message: `เดือน "${get("month")}" ไม่ถูกต้อง ต้องเป็นรูปแบบ YYYY-MM`,
        severity: "error",
      });
      return;
    }

    const previousRow = seen.get(period);
    if (previousRow) {
      fail(result, {
        row: rowNumber,
        field: "month",
        message: `เดือน ${period} ซ้ำกับบรรทัดที่ ${previousRow}`,
        severity: "error",
      });
      return;
    }

    const numbers: Partial<Record<BillCsvColumn, number | null>> = {};
    let hasError = false;

    for (const column of BILL_CSV_COLUMNS) {
      if (column === "month") continue;
      if (!headers.includes(column)) continue;
      const parsedCell = cellNumber.safeParse(get(column));
      if (!parsedCell.success) {
        fail(result, {
          row: rowNumber,
          field: column,
          message: `${column}: ${parsedCell.error.issues[0]?.message ?? "ค่าไม่ถูกต้อง"}`,
          severity: "error",
        });
        hasError = true;
        continue;
      }
      numbers[column] = parsedCell.data;
    }

    if (hasError) return;

    const peakKwh = numbers.peak_kwh ?? null;
    const offpeakKwh = numbers.offpeak_kwh ?? null;
    const providedTotalKwh = numbers.total_kwh ?? null;
    const demandKw = numbers.demand_kw ?? null;
    const amountBaht = numbers.amount_baht ?? null;

    if (peakKwh === null || peakKwh < 0) {
      fail(result, { row: rowNumber, field: "peak_kwh", message: "peak_kwh ต้องเป็นตัวเลข ≥ 0", severity: "error" });
      return;
    }
    if (offpeakKwh === null || offpeakKwh < 0) {
      fail(result, { row: rowNumber, field: "offpeak_kwh", message: "offpeak_kwh ต้องเป็นตัวเลข ≥ 0", severity: "error" });
      return;
    }
    if (demandKw !== null && demandKw < 0) {
      fail(result, { row: rowNumber, field: "demand_kw", message: "demand_kw ต้องไม่ติดลบ", severity: "error" });
      return;
    }
    if (amountBaht !== null && amountBaht <= 0) {
      fail(result, { row: rowNumber, field: "amount_baht", message: "amount_baht ต้องมากกว่า 0", severity: "error" });
      return;
    }

    const sum = peakKwh + offpeakKwh;
    const totalKwh = providedTotalKwh ?? sum;

    if (providedTotalKwh !== null && providedTotalKwh <= 0) {
      fail(result, { row: rowNumber, field: "total_kwh", message: "total_kwh ต้องมากกว่า 0", severity: "error" });
      return;
    }
    if (totalKwh <= 0) {
      fail(result, { row: rowNumber, field: "total_kwh", message: "หน่วยไฟรวมต้องมากกว่า 0", severity: "error" });
      return;
    }
    if (providedTotalKwh !== null && Math.abs(sum - providedTotalKwh) > Math.max(1, providedTotalKwh * TOTAL_TOLERANCE_RATIO)) {
      fail(result, {
        row: rowNumber,
        field: "total_kwh",
        message: `total_kwh (${providedTotalKwh}) ไม่เท่ากับ peak+offpeak (${sum.toFixed(2)}) — ระบบจะใช้ค่าตามไฟล์`,
        severity: "warning",
      });
    }

    // ลงทะเบียนเดือนหลังจากตรวจทุกฟิลด์ผ่านแล้วเท่านั้น
    // (แถวที่ผิดรูปแบบจะได้ไม่ไปทำให้แถวถัดไปถูกมองว่า "ซ้ำ")
    seen.set(period, rowNumber);

    result.bills.push({
      period,
      peakKwh,
      offpeakKwh,
      totalKwh,
      demandKw,
      amountBaht: amountBaht === null ? null : Math.round(amountBaht * 100) / 100,
    });
  });

  result.bills.sort((a, b) => a.period.localeCompare(b.period));

  if (result.errors.length === 0 && result.bills.length === 0) {
    fail(result, { row: 0, message: "ไม่พบข้อมูลบิลในไฟล์", severity: "error" });
  }

  if (result.bills.length > 0 && result.bills.length !== 12) {
    fail(result, {
      row: 0,
      message: `พบข้อมูล ${result.bills.length} เดือน (แบบฟอร์มมาตรฐานใช้ 12 เดือน)`,
      severity: "warning",
    });
  }

  result.ok = result.errors.length === 0;
  return result;
}

/** สรุปยอดรวมของบิลทั้งชุด ใช้แสดง preview ก่อนบันทึก */
export function summarizeBills(bills: ParsedBill[]) {
  const totals = bills.reduce(
    (acc, bill) => ({
      peakKwh: acc.peakKwh + bill.peakKwh,
      offpeakKwh: acc.offpeakKwh + bill.offpeakKwh,
      totalKwh: acc.totalKwh + bill.totalKwh,
      amountBaht: acc.amountBaht + (bill.amountBaht ?? 0),
      monthsWithAmount: acc.monthsWithAmount + (bill.amountBaht === null ? 0 : 1),
      peakDemandKw: Math.max(acc.peakDemandKw, bill.demandKw ?? 0),
    }),
    { peakKwh: 0, offpeakKwh: 0, totalKwh: 0, amountBaht: 0, monthsWithAmount: 0, peakDemandKw: 0 },
  );

  const months = bills.length;
  const hasAmount = totals.monthsWithAmount > 0;

  return {
    ...totals,
    months,
    averageMonthlyKwh: months > 0 ? totals.totalKwh / months : 0,
    averageMonthlyBaht: hasAmount ? totals.amountBaht / totals.monthsWithAmount : 0,
    /** ค่าไฟเฉลี่ยต่อหน่วย (บาท/kWh) — ใช้เป็น blended tariff ของโครงการ (null ถ้าไม่มีข้อมูลยอดเงิน) */
    averageRateBahtPerKwh:
      hasAmount && totals.totalKwh > 0 ? totals.amountBaht / totals.totalKwh : null,
  };
}
