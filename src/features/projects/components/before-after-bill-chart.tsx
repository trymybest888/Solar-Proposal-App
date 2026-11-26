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

export type MonthlyBillComparePoint = {
  label: string;
  beforeBaht: number;
  afterBaht: number;
};

export function BeforeAfterBillChart({ data }: { data: MonthlyBillComparePoint[] }) {
  if (data.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-slate-200 text-xs text-slate-400">
        ยังไม่มีข้อมูลบิลสำหรับเปรียบเทียบ
      </div>
    );
  }

  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 16, left: 8, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
          <XAxis dataKey="label" tick={{ fontSize: 12 }} />
          <YAxis
            tick={{ fontSize: 12 }}
            tickFormatter={(v: number) => `${(v / 1000).toFixed(0)}k`}
          />
          <Tooltip
  formatter={(value) =>
    `${Math.round(Number(value ?? 0)).toLocaleString("th-TH")} บาท`
  }
/>
          <Legend />
          <Bar dataKey="beforeBaht" name="ค่าไฟก่อนติดโซลาร์" fill="#94a3b8" radius={[4, 4, 0, 0]} />
          <Bar dataKey="afterBaht" name="ค่าไฟหลังติดโซลาร์" fill="#10b981" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}