import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, ArrowLeft, Info } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { listEquipment } from "@/features/equipment/service";
import { BillChartPanel } from "@/features/projects/components/bill-chart-panel";
import { ProjectActions } from "@/features/projects/components/project-actions";
import { ProjectCalculation } from "@/features/projects/components/project-calculation";
import { getProject } from "@/features/projects/service";
import { PROJECT_STATUS_LABEL, PROJECT_STATUS_TONE } from "@/features/projects/types";
import { getSolarSettings } from "@/features/settings/service";
import { toSolarSettings } from "@/lib/solarCalculator";
import { formatBaht, formatBillingPeriod, formatNumber, formatThaiDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>;
}): Promise<Metadata> {
  const { projectId } = await params;
  const project = await getProject(projectId).catch(() => null);

  return { title: project ? `${project.name} (${project.code})` : "โครงการ" };
}

/**
 * หน้าผลการคำนวณของโครงการ
 *
 * ดึงข้อมูลจาก DB: โครงการ + บิล 12 เดือน + อุปกรณ์ทั้งหมด + Setting
 * แล้วส่งให้ client component คำนวณสด (pure function ตัวเดียวกับ server)
 */
export default async function ProjectDetailPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;

  const project = await getProject(projectId).catch(() => null);
  if (!project) notFound();

  const [equipment, solarSettings] = await Promise.all([
    listEquipment({ includeInactive: true }),
    getSolarSettings(),
  ]);

  const settings = toSolarSettings(solarSettings);
  const panels = equipment.filter((item) => item.category === "PANEL");
  const inverters = equipment.filter((item) => item.category === "INVERTER");

  const totalKwh = project.bills.reduce((sum, bill) => sum + bill.totalKwh, 0);
  const monthlyAverageKwh = project.bills.length > 0 ? totalKwh / project.bills.length : 0;
  const monthlyBillDemandKw = project.bills.map((bill) => bill.demandKw ?? 0);

  const chartData = project.bills.map((bill) => ({
    label: formatBillingPeriod(bill.period),
    peakKwh: bill.peakKwh,
    offpeakKwh: bill.offpeakKwh,
  }));

  const totals = project.bills.reduce(
    (acc, bill) => ({
      peakKwh: acc.peakKwh + bill.peakKwh,
      offpeakKwh: acc.offpeakKwh + bill.offpeakKwh,
      totalKwh: acc.totalKwh + bill.totalKwh,
      demandKw: Math.max(acc.demandKw, bill.demandKw ?? 0),
    }),
    { peakKwh: 0, offpeakKwh: 0, totalKwh: 0, demandKw: 0 },
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href="/projects"
            className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700"
          >
            <ArrowLeft className="size-3.5" aria-hidden />
            กลับรายการโครงการ
          </Link>

          <h1 className="mt-1 text-xl font-semibold text-slate-900">{project.name}</h1>

          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-600">
            <span className="font-mono text-xs text-slate-400">{project.code}</span>
            <Badge tone={PROJECT_STATUS_TONE[project.status]}>
              {PROJECT_STATUS_LABEL[project.status]}
            </Badge>
            <span className="text-slate-300">|</span>
            <span>ลูกค้า: {project.customerName}</span>
            {project.customerPhone ? (
              <span className="text-slate-400">· {project.customerPhone}</span>
            ) : null}
            {project.calculatedAt ? (
              <span className="text-slate-400">· คำนวณล่าสุด {formatThaiDate(project.calculatedAt)}</span>
            ) : null}
          </div>
        </div>

        <ProjectActions projectId={project.id} projectName={project.name} />
      </div>

      {project.bills.length === 0 ? (
        <div className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            ยังไม่มีบิลค่าไฟ —{" "}
            <Link href={`/projects/${project.id}/edit`} className="underline">
              เพิ่มบิลค่าไฟ
            </Link>{" "}
            เพื่อให้ระบบคำนวณขนาดระบบได้
          </span>
        </div>
      ) : null}

      {project.calculationWarnings.length > 0 ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
          <p className="flex items-center gap-1.5 font-medium">
            <AlertTriangle className="size-4" aria-hidden />
            ข้อควรตรวจสอบจากการคำนวณ
          </p>
          <ul className="mt-1 space-y-0.5 text-xs">
            {project.calculationWarnings.map((warning) => (
              <li key={warning}>• {warning}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <ProjectCalculation
        projectId={project.id}
        quotationHref={`/projects/${project.id}/quotation`}
        settings={settings}
        monthlyAverageKwh={monthlyAverageKwh}
        monthlyBillDemandKw={monthlyBillDemandKw}
        billMonths={project.billCount}
        bills={project.bills}
        panels={panels}
        inverters={inverters}
        initialPanelId={project.panelId}
        initialInverterId={project.inverterId}
        initialInverterCount={project.inverterCount}
      />

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-sm font-semibold text-slate-900">ข้อมูลลูกค้า / หน้างาน</h2>
        <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["ผู้ติดต่อ", project.customerName],
            ["โทรศัพท์", project.customerPhone ?? "—"],
            ["อีเมล", project.customerEmail ?? "—"],
            ["จังหวัด", project.province ?? "—"],
            ["ที่อยู่ติดตั้ง", project.siteAddress ?? "—"],
            ["หมายเหตุ", project.notes ?? "—"],
            ["ดีมานด์สูงสุดจากบิล", `${formatNumber(totals.demandKw, 1)} kW`],
            ["ยอดค่าไฟรวม (ถ้ามี)", project.bills.some((bill) => bill.amountBaht !== null) ? formatBaht(project.bills.reduce((sum, bill) => sum + (bill.amountBaht ?? 0), 0)) : "—"],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-slate-500">{label}</dt>
              <dd className="text-slate-800">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">การใช้ไฟรายเดือน (Peak / Off-Peak)</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              รวม {formatNumber(totals.totalKwh, 0)} kWh จาก {project.billCount} เดือน
            </p>
          </div>
          <Link
            href={`/projects/${project.id}/edit`}
            className="text-xs text-brand-700 underline decoration-brand-300 underline-offset-2"
          >
            แก้ไขบิล
          </Link>
        </div>

        <div className="mt-3">
          <BillChartPanel data={chartData} />
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <h2 className="border-b border-slate-200 px-4 py-3 text-sm font-semibold text-slate-900">
          ตารางบิลค่าไฟ
        </h2>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                <th className="px-4 py-2 font-medium">เดือน</th>
                <th className="px-4 py-2 text-right font-medium">Peak (kWh)</th>
                <th className="px-4 py-2 text-right font-medium">Off-Peak (kWh)</th>
                <th className="px-4 py-2 text-right font-medium">รวม (kWh)</th>
                <th className="px-4 py-2 text-right font-medium">Demand (kW)</th>
                <th className="px-4 py-2 text-right font-medium">ค่าไฟ (บาท)</th>
              </tr>
            </thead>

            <tbody>
              {project.bills.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    ยังไม่มีบิล —{" "}
                    <Link href={`/projects/${project.id}/edit`} className="text-brand-700 underline">
                      เพิ่มบิลค่าไฟ
                    </Link>
                  </td>
                </tr>
              ) : (
                project.bills.map((bill) => (
                  <tr key={bill.id} className="border-b border-slate-100 last:border-0">
                    <td className="px-4 py-2 text-slate-700">{formatBillingPeriod(bill.period)}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-slate-700">
                      {formatNumber(bill.peakKwh, 0)}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums text-slate-700">
                      {formatNumber(bill.offpeakKwh, 0)}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums text-slate-900">
                      {formatNumber(bill.totalKwh, 0)}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums text-slate-700">
                      {bill.demandKw === null ? "—" : formatNumber(bill.demandKw, 1)}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums text-slate-700">
                      {bill.amountBaht === null ? "—" : formatBaht(bill.amountBaht)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>

            {project.bills.length > 0 ? (
              <tfoot>
                <tr className="bg-slate-50 text-sm font-medium text-slate-700">
                  <td className="px-4 py-2">รวม</td>
                  <td className="px-4 py-2 text-right tabular-nums">{formatNumber(totals.peakKwh, 0)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{formatNumber(totals.offpeakKwh, 0)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{formatNumber(totals.totalKwh, 0)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{formatNumber(totals.demandKw, 1)}</td>
                  <td className="px-4 py-2 text-right text-slate-400">—</td>
                </tr>
              </tfoot>
            ) : null}
          </table>
        </div>
      </section>
    </div>
  );
}
