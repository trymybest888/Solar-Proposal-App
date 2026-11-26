"use client";

import dynamic from "next/dynamic";

import type { BillChartPoint } from "./bill-usage-chart";

/**
 * ห่อกราฟด้วย dynamic import แบบ ssr:false
 * เพราะ Recharts ต้องวัดขนาด container จริง (ResizeObserver) จึงไม่ควรเรนเดอร์ตอน SSR
 */
const BillUsageChart = dynamic(() => import("./bill-usage-chart").then((mod) => mod.BillUsageChart), {
  ssr: false,
  loading: () => (
    <div className="flex h-[280px] items-center justify-center rounded-lg bg-slate-50 text-sm text-slate-400">
      กำลังโหลดกราฟ...
    </div>
  ),
});

export function BillChartPanel({
  data,
  height,
}: {
  data: BillChartPoint[];
  height?: number;
}) {
  return <BillUsageChart data={data} height={height} />;
}
