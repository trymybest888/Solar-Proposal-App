import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, ArrowLeft, Info } from "lucide-react";

import { CalculationError } from "@/features/calculation/service";
import { PrintButton } from "@/features/quotation/components/print-button";
import { getQuotationData } from "@/features/quotation/service";
import type { QuotationData } from "@/features/quotation/types";
import { formatNumber, formatThaiDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>;
}): Promise<Metadata> {
  const { projectId } = await params;
  try {
    const data = await getQuotationData(projectId);
    return { title: `ใบเสนอราคา ${data.documentNo}` };
  } catch {
    return { title: "ใบเสนอราคา" };
  }
}

/** จัดรูปแบบตัวเลขแบบบัญชี (คั่นหลักพัน, 2 ตำแหน่ง) */
function money(value: number): string {
  return new Intl.NumberFormat("th-TH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export default async function QuotationPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;

  let data: QuotationData;
  try {
    data = await getQuotationData(projectId);
  } catch (error) {
    if (error instanceof CalculationError) {
      return (
        <div className="mx-auto max-w-2xl rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
          <p className="flex items-center gap-1.5 text-base font-semibold">
            <AlertTriangle className="size-4" aria-hidden />
            ยังออกใบเสนอราคาไม่ได้
          </p>
          <p className="mt-2">{error.message}</p>
          <Link
            href={`/projects/${projectId}`}
            className="mt-4 inline-flex items-center gap-1 text-amber-900 underline underline-offset-2"
          >
            <ArrowLeft className="size-4" aria-hidden />
            กลับไปหน้าผลการคำนวณ
          </Link>
        </div>
      );
    }

    notFound();
  }

  return (
    <div className="min-h-screen bg-slate-100 py-6 print:min-h-0 print:bg-white print:py-0">
      {/* ── แถบเครื่องมือ (ไม่พิมพ์) ─────────────────────────────────────── */}
      <div className="mx-auto mb-4 flex w-full max-w-[210mm] items-center justify-between gap-3 px-1 print:hidden">
        <Link
          href={`/projects/${projectId}`}
          className="inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="size-4" aria-hidden />
          กลับหน้าผลการคำนวณ
        </Link>
        <PrintButton />
      </div>

      {data.warnings.length > 0 ? (
        <div className="mx-auto mb-4 w-full max-w-[210mm] rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 print:hidden">
          <p className="flex items-center gap-1.5 font-medium">
            <Info className="size-3.5" aria-hidden />
            ข้อควรตรวจสอบก่อนส่งเอกสาร
          </p>
          <ul className="mt-1 space-y-0.5">
            {data.warnings.map((warning) => (
              <li key={warning}>• {warning}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {/* ── กระดาษ A4 ─────────────────────────────────────────────────────── */}
      <article className="a4-sheet mx-auto w-full max-w-[210mm] bg-white px-[14mm] py-[12mm] text-[11px] leading-relaxed text-slate-800 shadow-xl print:max-w-none print:px-0 print:py-0 print:shadow-none">
        {/* หัวเอกสาร */}
        <header className="flex items-start justify-between gap-8 border-b-2 border-slate-900 pb-3">
          <div className="min-w-0">
            <p className="text-base font-bold tracking-tight text-slate-900">{data.company.name}</p>
            <p className="mt-0.5 text-[9px] text-slate-500">
              เลขประจำตัวผู้เสียภาษี {data.company.taxId}
            </p>
            <p className="mt-0.5 max-w-[105mm] text-[9px] leading-snug text-slate-500">
              {data.company.address}
            </p>
            <p className="text-[9px] text-slate-500">
              โทร. {data.company.phone} · {data.company.email}
            </p>
          </div>

          <div className="shrink-0 text-right">
            <p className="text-[8px] font-semibold tracking-[0.25em] text-slate-400">QUOTATION</p>
            <h1 className="text-2xl leading-tight font-bold text-slate-900">ใบเสนอราคา</h1>

            <dl className="mt-2 space-y-0.5 text-[9px]">
              <div className="flex justify-end gap-2">
                <dt className="text-slate-500">เลขที่</dt>
                <dd className="font-semibold text-slate-900">{data.documentNo}</dd>
              </div>
              <div className="flex justify-end gap-2">
                <dt className="text-slate-500">วันที่ออกเอกสาร</dt>
                <dd className="text-slate-800">{formatThaiDate(data.issueDate)}</dd>
              </div>
              <div className="flex justify-end gap-2">
                <dt className="text-slate-500">ใช้ได้ถึง</dt>
                <dd className="text-slate-800">{formatThaiDate(data.validUntil)}</dd>
              </div>
            </dl>
          </div>
        </header>

        {/* แถบสรุประบบ */}
        <div className="mt-3 grid grid-cols-4 gap-3 rounded-md bg-slate-900 px-3 py-2 text-white">
          <div>
            <p className="text-[8px] tracking-wider text-slate-400 uppercase">ขนาดระบบ</p>
            <p className="text-base leading-tight font-bold">{formatNumber(data.system.kwp, 2)} kWp</p>
          </div>
          <div>
            <p className="text-[8px] tracking-wider text-slate-400 uppercase">แผงโซลาร์</p>
            <p className="text-[10px] leading-snug font-semibold">
              {data.system.panelCount} แผง
              <span className="block text-[8px] font-normal text-slate-300">
                {data.system.panelLabel}
              </span>
            </p>
          </div>
          <div>
            <p className="text-[8px] tracking-wider text-slate-400 uppercase">อินเวอร์เตอร์</p>
            <p className="text-[10px] leading-snug font-semibold">
              {data.system.inverterCount} เครื่อง
              <span className="block text-[8px] font-normal text-slate-300">
                {data.system.inverterLabel}
              </span>
            </p>
          </div>
          <div>
            <p className="text-[8px] tracking-wider text-slate-400 uppercase">DC/AC · ผลิตได้/ปี</p>
            <p className="text-[10px] leading-snug font-semibold">
              {formatNumber(data.system.dcAcRatio, 2)}
              <span className="block text-[8px] font-normal text-slate-300">
                {formatNumber(data.system.year1ProductionKwh, 0)} kWh
              </span>
            </p>
          </div>
        </div>

        {/* ลูกค้า / โครงการ */}
        <section className="avoid-break mt-3 grid grid-cols-2 gap-3">
          <div className="rounded border border-slate-200 px-3 py-2">
            <p className="text-[8px] tracking-wider text-slate-400 uppercase">ลูกค้า</p>
            <p className="mt-0.5 text-[12px] font-semibold text-slate-900">{data.customer.name}</p>
            {data.customer.phone ? (
              <p className="text-[9px] text-slate-600">โทร. {data.customer.phone}</p>
            ) : null}
            {data.customer.email ? (
              <p className="text-[9px] text-slate-600">อีเมล {data.customer.email}</p>
            ) : null}
            {data.customer.address ? (
              <p className="mt-1 text-[9px] leading-snug text-slate-500">{data.customer.address}</p>
            ) : null}
          </div>

          <div className="rounded border border-slate-200 px-3 py-2">
            <p className="text-[8px] tracking-wider text-slate-400 uppercase">โครงการ</p>
            <p className="mt-0.5 text-[12px] font-semibold text-slate-900">{data.project.name}</p>
            <p className="text-[9px] text-slate-600">รหัสโครงการ {data.project.code}</p>
            {data.project.siteAddress ? (
              <p className="mt-1 text-[9px] leading-snug text-slate-500">
                สถานที่ติดตั้ง {data.project.siteAddress}
                {data.project.province ? ` จ.${data.project.province}` : ""}
              </p>
            ) : null}
          </div>
        </section>

        {/* BOQ */}
        <section className="avoid-break mt-4">
          <h2 className="text-[11px] font-bold text-slate-900">
            ตาราง BOQ (Bill of Quantities)
          </h2>

          <table className="mt-1 w-full border-collapse text-[10px]">
            <thead>
              <tr className="bg-slate-100 text-slate-600">
                <th className="w-7 border border-slate-300 px-1.5 py-1 text-center font-semibold">#</th>
                <th className="border border-slate-300 px-2 py-1 text-left font-semibold">รายการ</th>
                <th className="w-14 border border-slate-300 px-1.5 py-1 text-center font-semibold">
                  จำนวน
                </th>
                <th className="w-14 border border-slate-300 px-1.5 py-1 text-center font-semibold">
                  หน่วย
                </th>
                <th className="w-24 border border-slate-300 px-2 py-1 text-right font-semibold">
                  ราคา/หน่วย
                </th>
                <th className="w-26 border border-slate-300 px-2 py-1 text-right font-semibold">
                  รวม (บาท)
                </th>
              </tr>
            </thead>

            <tbody>
              {data.boq.map((line) => (
                <tr key={line.no}>
                  <td className="border border-slate-200 px-1.5 py-1 text-center text-slate-500">
                    {line.no}
                  </td>
                  <td className="border border-slate-200 px-2 py-1">
                    <p className="font-medium text-slate-800">{line.title}</p>
                    <p className="text-[8.5px] leading-snug text-slate-500">{line.detail}</p>
                  </td>
                  <td className="border border-slate-200 px-1.5 py-1 text-center tabular-nums">
                    {formatNumber(line.qty, 0)}
                  </td>
                  <td className="border border-slate-200 px-1.5 py-1 text-center text-slate-600">
                    {line.unit}
                  </td>
                  <td className="border border-slate-200 px-2 py-1 text-right tabular-nums">
                    {money(line.unitPriceBaht)}
                  </td>
                  <td className="border border-slate-200 px-2 py-1 text-right font-medium tabular-nums">
                    {money(line.totalBaht)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {/* ยอดรวม */}
        <div className="avoid-break mt-2 flex justify-end">
          <table className="w-[85mm] text-[10px]">
            <tbody>
              <tr>
                <td className="py-0.5 text-slate-500">ยอดรวมก่อน VAT</td>
                <td className="py-0.5 text-right tabular-nums text-slate-800">
                  {money(data.subtotalBaht)}
                </td>
              </tr>
              <tr>
                <td className="py-0.5 text-slate-500">VAT {formatNumber(data.vatPct, 0)}%</td>
                <td className="py-0.5 text-right tabular-nums text-slate-800">
                  {money(data.vatBaht)}
                </td>
              </tr>
              <tr className="border-t border-slate-900">
                <td className="py-1 text-[11px] font-semibold text-slate-900">ยอดรวมสุทธิ</td>
                <td className="py-1 text-right text-[13px] font-bold tabular-nums text-slate-900">
                  {money(data.grandTotalBaht)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <p className="mt-1 text-right text-[8px] text-slate-400">
          ราคาข้างต้นยังไม่หักภาษีหัก ณ ที่จ่าย {formatNumber(data.withholdingTaxPct, 0)}%
        </p>

        {/* สรุปความคุ้มค่า */}
        <section className="avoid-break mt-4">
          <h2 className="text-[11px] font-bold text-slate-900">สรุปความคุ้มค่า (EPC vs PPA)</h2>

          <table className="mt-1 w-full border-collapse text-[10px]">
            <thead>
              <tr className="bg-slate-100 text-slate-600">
                <th className="border border-slate-300 px-2 py-1 text-left font-semibold">รายการ</th>
                <th className="w-40 border border-slate-300 px-2 py-1 text-right font-semibold">
                  EPC (ซื้อขาด)
                </th>
                <th className="w-40 border border-slate-300 px-2 py-1 text-right font-semibold">
                  PPA ({formatNumber(data.ppa.termYears, 0)} ปี)
                </th>
              </tr>
            </thead>

            <tbody>
              <tr>
                <td className="border border-slate-200 px-2 py-1 text-slate-600">
                  เงินลงทุนเริ่มต้น (ก่อน VAT)
                </td>
                <td className="border border-slate-200 px-2 py-1 text-right tabular-nums">
                  {money(data.epc.sellingPriceBaht)}
                </td>
                <td className="border border-slate-200 px-2 py-1 text-right text-slate-600">
                  0 (ไม่ลงทุน)
                </td>
              </tr>
              <tr>
                <td className="border border-slate-200 px-2 py-1 text-slate-600">ประหยัดปีแรก</td>
                <td className="border border-slate-200 px-2 py-1 text-right tabular-nums">
                  {money(data.epc.year1SavingBaht)}
                </td>
                <td className="border border-slate-200 px-2 py-1 text-right tabular-nums">
                  {money(data.ppa.customerSavingYear1Baht)}
                </td>
              </tr>
              <tr>
                <td className="border border-slate-200 px-2 py-1 text-slate-600">ระยะคืนทุน</td>
                <td className="border border-slate-200 px-2 py-1 text-right tabular-nums">
                  {data.epc.paybackYears === null
                    ? "—"
                    : `${formatNumber(data.epc.paybackYears, 1)} ปี`}
                </td>
                <td className="border border-slate-200 px-2 py-1 text-right text-slate-600">
                  ไม่มีเงินลงทุน
                </td>
              </tr>
              <tr>
                <td className="border border-slate-200 px-2 py-1 text-slate-600">
                  ประหยัดรวม {formatNumber(data.ppa.termYears, 0)} ปี
                </td>
                <td className="border border-slate-200 px-2 py-1 text-right font-medium tabular-nums">
                  {money(data.epc.lifetimeSavingBaht)}
                </td>
                <td className="border border-slate-200 px-2 py-1 text-right font-medium tabular-nums">
                  {money(data.ppa.customerSavingTotalBaht)}
                </td>
              </tr>
            </tbody>
          </table>

          <p className="mt-1 text-[8px] leading-snug text-slate-400">
            * PPA คิดส่วนลด {formatNumber(data.ppa.discountPct, 0)}% ของเงินที่ประหยัดได้ โดยผลผลิตลดลงปีละ{" "}
            {formatNumber(data.degradationPct, 1)}% และค่า Demand คงที่ — ตัวเลขเป็นการประมาณการ
            อาจแตกต่างตามการใช้ไฟจริง
          </p>
        </section>

        {/* เงื่อนไข + ลายเซ็น */}
        <section className="avoid-break mt-4 grid grid-cols-[1.25fr_1fr] gap-5">
          <div>
            <h2 className="text-[10px] font-bold text-slate-900">เงื่อนไขการเสนอราคา</h2>
            <p className="mt-1 whitespace-pre-line text-[8.5px] leading-relaxed text-slate-600">
              {data.quotationTerms}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4 text-center text-[9px] text-slate-600">
            <div>
              <div className="mt-10 border-t border-slate-400 pt-1">ผู้เสนอราคา (บริษัท)</div>
              <p className="mt-0.5 text-[8px] text-slate-400">วันที่ ......../......../........</p>
            </div>
            <div>
              <div className="mt-10 border-t border-slate-400 pt-1">ผู้ยอมรับ (ลูกค้า)</div>
              <p className="mt-0.5 text-[8px] text-slate-400">วันที่ ......../......../........</p>
            </div>
          </div>
        </section>

        <footer className="mt-4 border-t border-slate-200 pt-2 text-center text-[8px] text-slate-400">
          เอกสารฉบับนี้ออกโดยระบบ Solar Proposal · เลขที่ {data.documentNo} · ราคาและข้อมูลเป็นข้อเสนอ
          เบื้องต้น ยังไม่ใช่สัญญา
        </footer>
      </article>
    </div>
  );
}
