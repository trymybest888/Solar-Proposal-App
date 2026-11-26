"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileUp,
  Plus,
  Save,
  Trash2,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { FormField, Input } from "@/components/ui/input";
import { parseBillCsv, type BillCsvIssue } from "@/features/bills/csv";
import { apiRequest, ClientApiError, zodErrorsToFields } from "@/lib/client-api";
import { formatBillingPeriod, formatNumber } from "@/lib/utils";

import { BILL_PERIOD_REGEX, projectInputSchema } from "../schemas";
import type { ProjectDetail, ProjectFormInitial } from "../types";
import { BillChartPanel } from "./bill-chart-panel";

type BillRow = {
  period: string;
  peak: string;
  offpeak: string;
  demand: string;
};

type Banner = { tone: "success" | "error"; text: string };

/** อ่านตัวเลขจาก input — ค่าว่างถือเป็น 0 */
function parseNumber(raw: string): number {
  const cleaned = raw.trim().replace(/,/g, "");
  if (cleaned === "") return 0;
  return Number(cleaned);
}

function toRows(periods: string[], initial?: ProjectFormInitial): BillRow[] {
  if (initial) {
    return initial.bills.map((bill) => ({
      period: bill.period,
      peak: String(bill.peakKwh),
      offpeak: String(bill.offpeakKwh),
      demand: bill.demandKw === null ? "" : String(bill.demandKw),
    }));
  }

  return periods.map((period) => ({ period, peak: "", offpeak: "", demand: "" }));
}

/**
 * ฟอร์มสร้าง/แก้ไขโครงการ + บิลค่าไฟ 12 เดือน
 *
 * - ตารางบิลแก้ไขได้ (เพิ่ม/ลบเดือน) พร้อมยอดรวมต่อแถว
 * - อัปโหลด CSV แล้ว parse ฝั่ง client (papaparse) เติมลงตารางทันที
 * - กราฟ Recharts อัปเดตทันทีทุกครั้งที่ค่าหรือข้อมูลเปลี่ยน
 * - บันทึกแล้วพาไปหน้า /projects/[id] (หน้าผลการคำนวณของโครงการ)
 */
export function ProjectForm({
  mode,
  defaultPeriods,
  initial,
}: {
  mode: "create" | "edit";
  defaultPeriods: string[];
  initial?: ProjectFormInitial;
}) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState(initial?.name ?? "");
  const [customerName, setCustomerName] = useState(initial?.customerName ?? "");
  const [customerPhone, setCustomerPhone] = useState(initial?.customerPhone ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [rows, setRows] = useState<BillRow[]>(() => toRows(defaultPeriods, initial));

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({});
  const [banner, setBanner] = useState<Banner | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [csvIssues, setCsvIssues] = useState<BillCsvIssue[]>([]);
  const [csvFileName, setCsvFileName] = useState<string | null>(null);
  const [csvBusy, setCsvBusy] = useState(false);

  const updateRow = (index: number, patch: Partial<BillRow>) => {
    setRows((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
    setRowErrors((prev) => {
      if (!prev[index]) return prev;
      const next = { ...prev };
      delete next[index];
      return next;
    });
  };

  const addRow = () => {
    // ต่อเดือนถัดจากแถวสุดท้าย (ถ้า parse ไม่ได้ให้ใช้เดือนปัจจุบัน)
    const lastPeriod = rows.at(-1)?.period ?? "";
    const [year, month] = lastPeriod.split("-").map(Number);
    const nextDate =
      Number.isFinite(year) && Number.isFinite(month)
        ? new Date(year, month, 1) // month เป็น 1-based → สร้างเดือนถัดไปได้ตรง
        : new Date();

    const nextPeriod = `${nextDate.getFullYear()}-${String(nextDate.getMonth() + 1).padStart(2, "0")}`;
    setRows((prev) => [...prev, { period: nextPeriod, peak: "", offpeak: "", demand: "" }]);
  };

  const removeRow = (index: number) => {
    setRows((prev) => prev.filter((_, i) => i !== index));
    setRowErrors({});
  };

  const resetRows = () => {
    setRows(toRows(defaultPeriods, initial));
    setRowErrors({});
    setCsvIssues([]);
    setCsvFileName(null);
    setBanner(null);
  };

  // ── ข้อมูลสำหรับกราฟ/สรุป (คำนวณสดทุกครั้งที่ rows เปลี่ยน) ────────────────
  const chartData = useMemo(
    () =>
      rows
        .map((row) => ({
          label: BILL_PERIOD_REGEX.test(row.period) ? formatBillingPeriod(row.period) : row.period,
          peakKwh: Math.max(0, parseNumber(row.peak) || 0),
          offpeakKwh: Math.max(0, parseNumber(row.offpeak) || 0),
        }))
        .filter((point) => point.peakKwh + point.offpeakKwh > 0),
    [rows],
  );

  const totals = useMemo(() => {
    const peakKwh = rows.reduce((sum, row) => sum + Math.max(0, parseNumber(row.peak) || 0), 0);
    const offpeakKwh = rows.reduce((sum, row) => sum + Math.max(0, parseNumber(row.offpeak) || 0), 0);
    const totalKwh = peakKwh + offpeakKwh;
    const months = chartData.length;

    return {
      peakKwh,
      offpeakKwh,
      totalKwh,
      months,
      averageMonthlyKwh: months > 0 ? totalKwh / months : 0,
      peakSharePct: totalKwh > 0 ? (peakKwh / totalKwh) * 100 : 0,
    };
  }, [rows, chartData.length]);

  const warnings = useMemo(() => {
    const list: string[] = [];
    const filled = rows.filter((row) => row.peak.trim() !== "" || row.offpeak.trim() !== "");

    if (filled.length === 0) {
      list.push("ยังไม่มีบิลที่กรอกหน่วยไฟ");
    } else if (filled.length !== 12) {
      list.push(`กรอกบิลแล้ว ${filled.length} เดือน — แบบฟอร์มมาตรฐานใช้ 12 เดือน`);
    }

    const periods = filled.map((row) => row.period);
    if (new Set(periods).size !== periods.length) list.push("มีเดือนที่ซ้ำกันในตาราง");

    const invalidMonths = periods.filter((period) => !BILL_PERIOD_REGEX.test(period));
    if (invalidMonths.length > 0) list.push(`มีเดือนที่รูปแบบไม่ถูกต้อง: ${invalidMonths.slice(0, 3).join(", ")}`);

    const hasNegative = rows.some(
      (row) => parseNumber(row.peak) < 0 || parseNumber(row.offpeak) < 0 || parseNumber(row.demand) < 0,
    );
    if (hasNegative) list.push("มีค่าติดลบในตาราง — ต้องแก้ไขก่อนบันทึก");

    return list;
  }, [rows]);

  // ── อัปโหลด CSV (parse ฝั่ง client) ─────────────────────────────────────
  const handleCsvFile = async (file: File) => {
    setCsvBusy(true);
    setBanner(null);

    try {
      const text = await file.text();
      const parsed = parseBillCsv(text);
      setCsvFileName(file.name);
      setCsvIssues([...parsed.errors, ...parsed.warnings]);

      if (!parsed.ok) {
        setBanner({ tone: "error", text: "ไฟล์ CSV มีข้อผิดพลาด — ยังไม่ได้นำเข้าข้อมูล" });
        return;
      }

      setRows(
        parsed.bills.map((bill) => ({
          period: bill.period,
          peak: String(bill.peakKwh),
          offpeak: String(bill.offpeakKwh),
          demand: bill.demandKw === null ? "" : String(bill.demandKw),
        })),
      );
      setRowErrors({});
      setBanner({
        tone: "success",
        text: `นำเข้าบิล ${parsed.bills.length} เดือนจาก ${file.name} แล้ว`,
      });
    } catch {
      setBanner({ tone: "error", text: "อ่านไฟล์ไม่สำเร็จ กรุณาตรวจสอบว่าเป็นไฟล์ CSV" });
    } finally {
      setCsvBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const downloadSampleCsv = () => {
    const header = "month,peak_kwh,offpeak_kwh,demand_kw";
    const lines = rows.map((row, index) => {
      const fallback = defaultPeriods[index] ?? `2026-${String(index + 1).padStart(2, "0")}`;
      return [row.period || fallback, row.peak || "0", row.offpeak || "0", row.demand || ""].join(",");
    });
    const csv = [header, ...lines].join("\n");

    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "bills-template.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  // ── บันทึก ───────────────────────────────────────────────────────────────
  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBanner(null);
    setFieldErrors({});
    setRowErrors({});

    const bills: Array<{
      period: string;
      peakKwh: number;
      offpeakKwh: number;
      demandKw: number | null;
    }> = [];

    const issues: Record<number, string> = {};

    rows.forEach((row, index) => {
      const hasInput = row.peak.trim() !== "" || row.offpeak.trim() !== "" || row.demand.trim() !== "";
      if (!hasInput) return;

      const peak = parseNumber(row.peak);
      const offpeak = parseNumber(row.offpeak);
      const demand = row.demand.trim() === "" ? null : parseNumber(row.demand);

      if (!BILL_PERIOD_REGEX.test(row.period)) {
        issues[index] = "เดือนต้องเป็นรูปแบบ YYYY-MM";
        return;
      }
      if (!Number.isFinite(peak) || peak < 0) {
        issues[index] = "หน่วย Peak ต้องเป็นตัวเลข ≥ 0";
        return;
      }
      if (!Number.isFinite(offpeak) || offpeak < 0) {
        issues[index] = "หน่วย Off-Peak ต้องเป็นตัวเลข ≥ 0";
        return;
      }
      if (demand !== null && (!Number.isFinite(demand) || demand < 0)) {
        issues[index] = "ค่า Demand ต้องเป็นตัวเลข ≥ 0";
        return;
      }
      if (peak + offpeak <= 0) {
        issues[index] = "หน่วยไฟรวมต้องมากกว่า 0";
        return;
      }

      bills.push({ period: row.period, peakKwh: peak, offpeakKwh: offpeak, demandKw: demand });
    });

    if (Object.keys(issues).length > 0) {
      setRowErrors(issues);
      setBanner({ tone: "error", text: "มีบิลที่กรอกไม่ถูกต้อง กรุณาตรวจสอบแถวที่ไฮไลต์" });
      return;
    }

    const payload = {
      name: name.trim(),
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      notes: notes.trim(),
      bills,
    };

    const parsed = projectInputSchema.safeParse(payload);
    if (!parsed.success) {
      setFieldErrors(zodErrorsToFields(parsed.error));
      setBanner({ tone: "error", text: "ข้อมูลไม่ครบหรือไม่ถูกต้อง กรุณาตรวจสอบช่องที่แจ้งเตือน" });
      return;
    }

    setSubmitting(true);
    try {
      const saved =
        mode === "edit" && initial
          ? await apiRequest<ProjectDetail>(`/api/projects/${initial.id}`, {
              method: "PUT",
              body: JSON.stringify(parsed.data),
            })
          : await apiRequest<ProjectDetail>("/api/projects", {
              method: "POST",
              body: JSON.stringify(parsed.data),
            });

      router.push(`/projects/${saved.id}`);
      router.refresh();
    } catch (error) {
      if (error instanceof ClientApiError) {
        setFieldErrors(error.fieldMessages);
        setBanner({ tone: "error", text: error.message });
      } else {
        setBanner({ tone: "error", text: "บันทึกไม่สำเร็จ กรุณาลองใหม่อีกครั้ง" });
      }
      setSubmitting(false);
    }
  };

  const billsError =
    fieldErrors.bills ?? Object.entries(fieldErrors).find(([key]) => key.startsWith("bills"))?.[1];

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      {banner ? (
        <div
          role="status"
          className={
            banner.tone === "success"
              ? "flex items-start gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
              : "flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"
          }
        >
          {banner.tone === "success" ? (
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
          ) : (
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          )}
          <span className="flex-1">{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="text-xs underline">
            ปิด
          </button>
        </div>
      ) : null}

      {/* ── ข้อมูลโครงการ ─────────────────────────────────────────────── */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-sm font-semibold text-slate-900">ข้อมูลโครงการ</h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <FormField id="name" label="ชื่อโครงการ" required error={fieldErrors.name}>
            <Input
              id="name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="โซลาร์รูฟท็อป โรงงาน ABC"
              invalid={Boolean(fieldErrors.name)}
            />
          </FormField>

          <FormField id="customerName" label="ชื่อลูกค้า" required error={fieldErrors.customerName}>
            <Input
              id="customerName"
              value={customerName}
              onChange={(event) => setCustomerName(event.target.value)}
              placeholder="บริษัท ABC จำกัด"
              invalid={Boolean(fieldErrors.customerName)}
            />
          </FormField>

          <FormField id="customerPhone" label="เบอร์โทรศัพท์" error={fieldErrors.customerPhone}>
            <Input
              id="customerPhone"
              value={customerPhone}
              onChange={(event) => setCustomerPhone(event.target.value)}
              placeholder="02-000-0000"
              invalid={Boolean(fieldErrors.customerPhone)}
            />
          </FormField>

          <FormField id="notes" label="หมายเหตุ" error={fieldErrors.notes}>
            <Input
              id="notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="เช่น ต้องการติดตั้งไตรมาส 2"
              invalid={Boolean(fieldErrors.notes)}
            />
          </FormField>
        </div>
      </section>

      {/* ── บิลค่าไฟ ──────────────────────────────────────────────────── */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">บิลค่าไฟย้อนหลัง 12 เดือน</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              กรอกด้วยมือ หรืออัปโหลด CSV แล้วระบบจะเติมตารางให้อัตโนมัติ
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void handleCsvFile(file);
              }}
            />

            <Button
              variant="secondary"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={csvBusy || submitting}
            >
              <FileUp className="size-3.5" aria-hidden />
              {csvBusy ? "กำลังอ่านไฟล์..." : "อัปโหลดไฟล์ CSV"}
            </Button>

            <Button variant="ghost" size="sm" onClick={downloadSampleCsv} disabled={submitting}>
              <Download className="size-3.5" aria-hidden />
              ไฟล์ตัวอย่าง
            </Button>

            <Button variant="ghost" size="sm" onClick={resetRows} disabled={submitting}>
              ล้างตาราง
            </Button>
          </div>
        </div>

        {csvIssues.length > 0 ? (
          <div className="border-b border-amber-100 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
            <p className="font-medium">
              ผลตรวจไฟล์ {csvFileName ?? "CSV"}: พบ {csvIssues.filter((i) => i.severity === "error").length} ข้อผิดพลาด,{" "}
              {csvIssues.filter((i) => i.severity === "warning").length} คำเตือน
            </p>
            <ul className="mt-1 max-h-24 space-y-0.5 overflow-y-auto text-xs">
              {csvIssues.slice(0, 8).map((issue, index) => (
                <li key={`${issue.row}-${index}`}>
                  • บรรทัด {issue.row}: {issue.message}
                </li>
              ))}
              {csvIssues.length > 8 ? <li>• … และอีก {csvIssues.length - 8} รายการ</li> : null}
            </ul>
          </div>
        ) : null}

        {billsError ? (
          <div className="flex items-start gap-2 border-b border-red-100 bg-red-50 px-4 py-2 text-sm text-red-700">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>{billsError}</span>
          </div>
        ) : null}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                <th className="w-10 px-3 py-2 font-medium">#</th>
                <th className="px-3 py-2 font-medium">เดือน</th>
                <th className="px-3 py-2 text-right font-medium">Peak (kWh)</th>
                <th className="px-3 py-2 text-right font-medium">Off-Peak (kWh)</th>
                <th className="px-3 py-2 text-right font-medium">Demand (kW)</th>
                <th className="px-3 py-2 text-right font-medium">รวม (kWh)</th>
                <th className="w-12 px-3 py-2" />
              </tr>
            </thead>

            <tbody>
              {rows.map((row, index) => {
                const rowError = rowErrors[index];
                const rowTotal = Math.max(0, parseNumber(row.peak) || 0) + Math.max(0, parseNumber(row.offpeak) || 0);

                return (
                  <tr
                    key={`${row.period}-${index}`}
                    className={rowError ? "border-b border-red-100 bg-red-50/40" : "border-b border-slate-100"}
                  >
                    <td className="px-3 py-1.5 text-xs text-slate-400">{index + 1}</td>
                    <td className="px-3 py-1.5">
                      <Input
                        type="month"
                        value={row.period}
                        onChange={(event) => updateRow(index, { period: event.target.value })}
                        className="h-8 w-36"
                        aria-label={`เดือนของแถว ${index + 1}`}
                        invalid={Boolean(rowError)}
                      />
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      <Input
                        type="number"
                        min={0}
                        step="any"
                        value={row.peak}
                        onChange={(event) => updateRow(index, { peak: event.target.value })}
                        className="ml-auto h-8 w-28 text-right"
                        placeholder="0"
                        aria-label={`หน่วย Peak แถว ${index + 1}`}
                        invalid={Boolean(rowError)}
                      />
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      <Input
                        type="number"
                        min={0}
                        step="any"
                        value={row.offpeak}
                        onChange={(event) => updateRow(index, { offpeak: event.target.value })}
                        className="ml-auto h-8 w-28 text-right"
                        placeholder="0"
                        aria-label={`หน่วย Off-Peak แถว ${index + 1}`}
                        invalid={Boolean(rowError)}
                      />
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      <Input
                        type="number"
                        min={0}
                        step="any"
                        value={row.demand}
                        onChange={(event) => updateRow(index, { demand: event.target.value })}
                        className="ml-auto h-8 w-24 text-right"
                        placeholder="—"
                        aria-label={`ค่า Demand แถว ${index + 1}`}
                        invalid={Boolean(rowError)}
                      />
                    </td>
                    <td className="px-3 py-1.5 text-right text-xs tabular-nums text-slate-600">
                      {rowTotal > 0 ? formatNumber(rowTotal, 0) : "—"}
                    </td>
                    <td className="px-3 py-1.5 text-center">
                      <button
                        type="button"
                        onClick={() => removeRow(index)}
                        className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        aria-label={`ลบเดือนแถว ${index + 1}`}
                      >
                        <Trash2 className="size-3.5" aria-hidden />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>

            <tfoot>
              <tr className="bg-slate-50 text-sm font-medium text-slate-700">
                <td colSpan={2} className="px-3 py-2">
                  รวม {totals.months} เดือน
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{formatNumber(totals.peakKwh, 0)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{formatNumber(totals.offpeakKwh, 0)}</td>
                <td />
                <td className="px-3 py-2 text-right tabular-nums">{formatNumber(totals.totalKwh, 0)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>

        {rowErrors && Object.keys(rowErrors).length > 0 ? (
          <ul className="border-t border-red-100 bg-red-50 px-4 py-2 text-xs text-red-700">
            {Object.entries(rowErrors).map(([index, message]) => (
              <li key={index}>
                • แถว {Number(index) + 1}: {message}
              </li>
            ))}
          </ul>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-2.5">
          <Button variant="secondary" size="sm" onClick={addRow} disabled={submitting}>
            <Plus className="size-3.5" aria-hidden />
            เพิ่มเดือน
          </Button>
          <p className="text-xs text-slate-400">
            รองรับไฟล์ CSV คอลัมน์ month, peak_kwh, offpeak_kwh, demand_kw
          </p>
        </div>

        {warnings.length > 0 ? (
          <div className="border-t border-amber-100 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
            <p className="font-medium">ข้อควรตรวจสอบ</p>
            <ul className="mt-1 space-y-0.5 text-xs">
              {warnings.map((warning) => (
                <li key={warning}>• {warning}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      {/* ── กราฟ + สรุป ───────────────────────────────────────────────── */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">การใช้ไฟรายเดือน (Peak / Off-Peak)</h2>
            <p className="mt-0.5 text-xs text-slate-500">กราฟอัปเดตทันทีเมื่อกรอกหรืออัปโหลดข้อมูล</p>
          </div>
          <span className="text-xs text-slate-400">แสดงเฉพาะเดือนที่มีหน่วยไฟ</span>
        </div>

        <div className="mt-3">
          <BillChartPanel data={chartData} />
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: "หน่วยรวมทั้งหมด", value: `${formatNumber(totals.totalKwh, 0)} kWh` },
            { label: "เฉลี่ย/เดือน", value: `${formatNumber(totals.averageMonthlyKwh, 0)} kWh` },
            { label: "สัดส่วน Peak", value: `${formatNumber(totals.peakSharePct, 1)}%` },
            { label: "จำนวนเดือน", value: `${totals.months} / 12` },
          ].map((item) => (
            <div key={item.label} className="rounded-lg bg-slate-50 px-3 py-2">
              <dt className="text-xs text-slate-500">{item.label}</dt>
              <dd className="text-sm font-semibold text-slate-900">{item.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* ── ปุ่มบันทึก ─────────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <p className="text-xs text-slate-500">
          บันทึกแล้วระบบจะคำนวณขนาดระบบและพาไปหน้าผลการคำนวณของโครงการ
        </p>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => router.push("/projects")} disabled={submitting}>
            ยกเลิก
          </Button>
          <Button type="submit" disabled={submitting}>
            <Save className="size-4" aria-hidden />
            {submitting ? "กำลังบันทึก..." : mode === "edit" ? "บันทึกการแก้ไข" : "บันทึกโครงการ"}
          </Button>
        </div>
      </div>
    </form>
  );
}
