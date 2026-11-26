/** 12 เดือนล่าสุด (รวมเดือนปัจจุบัน) เรียงจากเก่า → ใหม่ — รูปแบบ YYYY-MM */
export function lastTwelvePeriods(reference: Date = new Date()): string[] {
  const periods: string[] = [];

  for (let offset = 11; offset >= 0; offset -= 1) {
    const date = new Date(reference.getFullYear(), reference.getMonth() - offset, 1);
    periods.push(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`);
  }

  return periods;
}
