"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export type BillChartPoint = {
  label: string;
  peakKwh: number;
  offpeakKwh: number;
};

const PEAK_COLOR = "#f59e0b";
const OFFPEAK_COLOR = "#0ea5e9";

/**
 * กราฟแท่งเปรียบเทียบการใช้ไฟรายเดือน แยก Peak / Off-Peak (stacked)
 * ใช้ในฟอร์มสร้างโครงการ (อัปเดตทันทีเมื่อกรอก/อัปโหลด) และหน้ารายละเอียดโครงการ
 */
export function BillUsageChart({ data, height = 280 }: { data: BillChartPoint[]; height?: number }) {
  if (data.length === 0) {
    return (
      <div
        className="flex items-center justify-center rounded-lg border border-dashed border-slate-200 text-sm text-slate-400"
        style={{ height }}
      >
        ยังไม่มีข้อมูลบิล — กรอกในตารางหรืออัปโหลด CSV เพื่อดูกราฟ
      </div>
    );
  }

  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748b" }} interval="preserveStartEnd" />
          <YAxis
            width={60}
            tick={{ fontSize: 11, fill: "#64748b" }}
            tickFormatter={(value: number) =>
              new Intl.NumberFormat("th-TH", { notation: "compact" }).format(value)
            }
          />
          <Tooltip
            formatter={(value, name) => [
              `${Number(value).toLocaleString("th-TH", { maximumFractionDigits: 2 })} kWh`,
              name,
            ]}
            labelFormatter={(label) => `เดือน ${label}`}
            contentStyle={{ borderRadius: 8, borderColor: "#e2e8f0", fontSize: 12 }}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="peakKwh" name="Peak" stackId="usage" fill={PEAK_COLOR} />
          <Bar dataKey="offpeakKwh" name="Off-Peak" stackId="usage" fill={OFFPEAK_COLOR} radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
