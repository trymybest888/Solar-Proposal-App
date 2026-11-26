import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** รวม class ของ Tailwind โดยให้ค่าที่อยู่หลังสุดชนะ (ใช้ร่วมกับ component ภายใน) */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/**
 * Prisma เก็บเงินเป็น Decimal ซึ่ง serialize ผ่าน JSON ไม่ได้ตรง ๆ
 * helper นี้ใช้แปลงเป็น number ที่จุดแสดงผลเท่านั้น (การคำนวณให้ทำใน Decimal)
 */
export function decimalToNumber(value: { toString(): string } | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const parsed = Number(value.toString());
  return Number.isFinite(parsed) ? parsed : null;
}

const bahtFormatter = new Intl.NumberFormat("th-TH", {
  style: "currency",
  currency: "THB",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const numberFormatter = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 2 });

export function formatBaht(value: number | string | null | undefined): string {
  if (value === null || value === undefined) return "-";
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) return "-";
  return bahtFormatter.format(parsed);
}

export function formatNumber(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "-";
  return new Intl.NumberFormat("th-TH", {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  }).format(value);
}

export function formatPercent(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "-";
  return `${formatNumber(value, digits)}%`;
}

/** "2026-01" → "ม.ค. 2569" (พ.ศ.) ใช้แสดงในกราฟ/ตารางบิล */
export function formatBillingPeriod(period: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(period);
  if (!match) return period;

  const [, year, month] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, 1));

  return new Intl.DateTimeFormat("th-TH", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

/** วันที่แบบไทย พ.ศ. เช่น 26 พ.ย. 2569 */
export function formatThaiDate(value: Date | string | null | undefined): string {
  if (!value) return "-";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "-";

  return new Intl.DateTimeFormat("th-TH", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Bangkok",
  }).format(date);
}
