"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Info,
  Save,
} from "lucide-react";

import type { EquipmentListItem } from "@/features/equipment/types";
import {
  calculateSolarProposal,
  type DcAcStatus,
  type SolarCalculationSettings,
} from "@/lib/solarCalculator";
import { apiRequest, ClientApiError } from "@/lib/client-api";
import { calculatePpaCompanyFinance } from "@/features/calculation/ppa-finance";
import { cn, formatBaht, formatBillingPeriod, formatNumber } from "@/lib/utils";
import { BeforeAfterBillChart } from "./before-after-bill-chart";

import type { ProjectDetail } from "../types";

const STATUS_TONE: Record<DcAcStatus, { badge: string; bar: string; label: string }> = {
  OK: { badge: "bg-emerald-50 text-emerald-700 ring-emerald-200", bar: "bg-emerald-500", label: "ปกติ" },
  UNDERSIZED: { badge: "bg-amber-50 text-amber-800 ring-amber-200", bar: "bg-amber-500", label: "อินเวอร์เตอร์ใหญ่เกินไป" },
  OVERLOADED: { badge: "bg-red-50 text-red-700 ring-red-200", bar: "bg-red-500", label: "อินเวอร์เตอร์จะตัดกำลัง" },
};

/** แถบแสดง DC/AC ratio พร้อมโซนสี (เหลือง = ต่ำกว่าเกณฑ์, เขียว = ปกติ, แดง = สูงกว่าเกณฑ์) */
function DcAcBar({ ratio, min, max, tone }: { ratio: number; min: number; max: number; tone: string }) {
  // ขยายโดเมนให้เห็นโซนนอกเกณฑ์ทั้งสองด้าน
  const domain = Math.max(2, max * 1.5);
  const pct = (value: number) => Math.min(100, Math.max(0, (value / domain) * 100));

  return (
    <div>
      <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
        <div className="absolute inset-y-0 left-0 bg-amber-300/70" style={{ width: `${pct(min)}%` }} />
        <div
          className="absolute inset-y-0 bg-emerald-400/70"
          style={{ left: `${pct(min)}%`, width: `${Math.max(0, pct(max) - pct(min))}%` }}
        />
        <div className="absolute inset-y-0 right-0 bg-red-400/70" style={{ left: `${pct(max)}%` }} />
        <div
          className={cn("absolute inset-y-0 w-[3px] rounded-full shadow", tone)}
          style={{ left: `calc(${pct(ratio)}% - 1.5px)` }}
          aria-hidden
        />
      </div>

      <div className="mt-1 flex justify-between text-[10px] text-slate-400">
        <span>0</span>
        <span>ต่ำสุด {min.toFixed(2)}</span>
        <span>สูงสุด {max.toFixed(2)}</span>
        <span>{domain.toFixed(1)}</span>
      </div>
    </div>
  );
}

function SummaryCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2.5">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="mt-0.5 text-lg font-semibold text-slate-900">{value}</p>
      {hint ? <p className="text-xs text-slate-400">{hint}</p> : null}
    </div>
  );
}

/**
 * ส่วนคำนวณของหน้าโครงการ (client)
 *
 * ใช้ `calculateSolarProposal()` ตัวเดียวกับที่ server ใช้บันทึกผล
 * → พอเปลี่ยนแผง/อินเวอร์เตอร์/จำนวน ตัวเลขทุกการ์ด (kWp, จำนวนแผง, DC/AC,
 *   พลังงาน, เงินที่ประหยัด, EPC, PPA) อัปเดตทันทีโดยไม่ต้องรอ server
 * แล้วค่อยกด "บันทึกอุปกรณ์" เพื่อเขียนลง DB + recalculate ฝั่ง server
 */
export function ProjectCalculation({
  projectId,
  quotationHref,
  settings,
  monthlyAverageKwh,
  monthlyBillDemandKw,
  billMonths,
  bills = [],
  panels,
  inverters,
  initialPanelId,
  initialInverterId,
  initialInverterCount,
}: {
  projectId: string;
  quotationHref: string;
  settings: SolarCalculationSettings;
  monthlyAverageKwh: number;
  monthlyBillDemandKw: number[];
  billMonths: number;
  bills?: Array<{
    period: string;
    peakKwh: number;
    offpeakKwh: number;
    demandKw: number | null;
  }>;
  panels: EquipmentListItem[];
  inverters: EquipmentListItem[];
  initialPanelId: string | null;
  initialInverterId: string | null;
  initialInverterCount: number | null;
}) {
  const router = useRouter();

  const [panelId, setPanelId] = useState(initialPanelId ?? panels[0]?.id ?? "");
  const [inverterId, setInverterId] = useState(initialInverterId ?? inverters[0]?.id ?? "");
  const [inverterCount, setInverterCount] = useState(String(initialInverterCount ?? 1));

  const [saved, setSaved] = useState({
    panelId: initialPanelId ?? "",
    inverterId: initialInverterId ?? "",
    inverterCount: String(initialInverterCount ?? 1),
  });

  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // อุปกรณ์ที่ปิดใช้งานยังเลือกได้ถ้าเป็นตัวที่บันทึกไว้ (เพื่อไม่ให้ค่าเดิมหาย)
  const panelOptions = useMemo(
    () => panels.filter((item) => item.isActive || item.id === panelId),
    [panels, panelId],
  );
  const inverterOptions = useMemo(
    () => inverters.filter((item) => item.isActive || item.id === inverterId),
    [inverters, inverterId],
  );

  const count = Number.parseInt(inverterCount, 10);

  const preview = useMemo(() => {
    const panel = panels.find((item) => item.id === panelId);
    const inverter = inverters.find((item) => item.id === inverterId);

    if (!panel?.wp || !inverter?.kwAc) return null;
    if (!Number.isFinite(count) || count < 1) return null;
    if (monthlyAverageKwh <= 0) return null;

    try {
      return calculateSolarProposal({
        monthlyAverageKwh,
        monthlyBillDemandKw,
        panelWatt: panel.wp,
        inverterAcKw: inverter.kwAc,
        inverterCount: count,
        settings,
      });
    } catch {
      return null;
    }
  }, [panels, inverters, panelId, inverterId, count, monthlyAverageKwh, monthlyBillDemandKw, settings]);

  // ── Bonus 1: ความคุ้มค่า PPA ฝั่งบริษัท (IRR, NPV 7%, คืนทุน) ────────────
  const ppaFinance = useMemo(() => {
    if (!preview || preview.panels.actualKwp <= 0) return null;

    const actualKwp = preview.panels.actualKwp;
    const annualDemandSavingsBaht = monthlyBillDemandKw.reduce(
      (sum, demandKw) => sum + Math.min(0.75 * actualKwp, demandKw) * 132.93,
      0,
    );
    const year1EnergySavingsBaht = Math.max(
      0,
      preview.savings.totalSavingBaht - annualDemandSavingsBaht,
    );
    const costPerWatt = preview.epc.costBaht / (actualKwp * 1000);

    return calculatePpaCompanyFinance({
      actualKwp,
      year1EnergySavingsBaht,
      annualDemandSavingsBaht,
      costPerWatt,
      ppaDiscountRate: settings.ppaDiscountPct / 100,
      contractYears: settings.ppaTermYears,
      degradationRate: settings.annualDegradationPct / 100,
    });
  }, [preview, monthlyBillDemandKw, settings]);

  // ── Bonus 2: ข้อมูลกราฟเทียบค่าไฟก่อน-หลังติดโซลาร์รายเดือน ──────────────
  const beforeAfterData = useMemo(() => {
    if (!preview || bills.length === 0) return [];

    const actualKwp = preview.panels.actualKwp;
    const annualDemandSavingsBaht = bills.reduce(
      (sum, b) => sum + Math.min(0.75 * actualKwp, b.demandKw ?? 0) * 132.93,
      0,
    );
    const monthlyEnergySaving =
      Math.max(0, preview.savings.totalSavingBaht - annualDemandSavingsBaht) / bills.length;

    return bills.map((bill) => {
      const beforeBaht =
        bill.peakKwh * (4.1839 + 0.1623) +
        bill.offpeakKwh * (2.6037 + 0.1623) +
        (bill.demandKw ?? 0) * 132.93;
      const monthlyDemandSaving = Math.min(0.75 * actualKwp, bill.demandKw ?? 0) * 132.93;
      const afterBaht = Math.max(0, beforeBaht - monthlyEnergySaving - monthlyDemandSaving);

      return {
        label: formatBillingPeriod(bill.period),
        beforeBaht,
        afterBaht,
      };
    });
  }, [preview, bills]);

  const dirty =
    panelId !== saved.panelId ||
    inverterId !== saved.inverterId ||
    String(count) !== saved.inverterCount;

  const handleSave = async () => {
    setSaving(true);
    setBanner(null);
    setFieldErrors({});

    try {
      await apiRequest<ProjectDetail>(`/api/projects/${projectId}/equipment`, {
        method: "PUT",
        body: JSON.stringify({ panelId, inverterId, inverterCount: count }),
      });

      setSaved({ panelId, inverterId, inverterCount: String(count) });
      setBanner({ tone: "success", text: "บันทึกอุปกรณ์ที่เลือกและคำนวณผลใหม่แล้ว" });
      router.refresh();
    } catch (error) {
      if (error instanceof ClientApiError) {
        setFieldErrors(error.fieldMessages);
        setBanner({ tone: "error", text: error.message });
      } else {
        setBanner({ tone: "error", text: "บันทึกอุปกรณ์ไม่สำเร็จ กรุณาลองใหม่" });
      }
    } finally {
      setSaving(false);
    }
  };

  const dcAcStatus: DcAcStatus = preview?.panels.status ?? "OK";
  const tone = STATUS_TONE[dcAcStatus];

  return (
    <div className="space-y-4">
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

      {/* ── 1) การ์ดสรุปผลคำนวณ (อัปเดตสดเมื่อเปลี่ยนอุปกรณ์) ─────────────── */}
      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">ผลการคำนวณ</h2>
          <span className="text-xs text-slate-400">
            คำนวณจากบิล {billMonths} เดือน · ข้อมูล {formatNumber(monthlyAverageKwh, 0)} kWh/เดือน
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <SummaryCard
            label="ขนาดระบบที่แนะนำ"
            value={preview ? `${formatNumber(preview.sizing.systemKw, 0)} kW` : "—"}
            hint={preview?.sizing.isMinSystemSizeApplied ? "ติดขนาดขั้นต่ำ" : undefined}
          />
          <SummaryCard
            label="kWp จริง"
            value={preview ? `${formatNumber(preview.panels.actualKwp, 2)} kWp` : "—"}
          />
          <SummaryCard
            label="จำนวนแผง"
            value={preview ? `${formatNumber(preview.panels.panelCount, 0)} แผง` : "—"}
            hint={preview ? `${formatNumber(preview.panels.panelWatt, 0)} Wp/แผง` : undefined}
          />
          <SummaryCard
            label="ผลิตได้ปีแรก"
            value={
              preview ? `${formatNumber(preview.production.year1ProductionKwh, 0)} kWh` : "—"
            }
          />
          <SummaryCard
            label="ประหยัดต่อปี"
            value={preview ? formatBaht(preview.savings.totalSavingBaht) : "—"}
            hint={
              preview
                ? `คืนทุน ${preview.epc.paybackYears === null ? "—" : `${formatNumber(preview.epc.paybackYears, 1)} ปี`}`
                : undefined
            }
          />
        </div>
      </section>

      {/* ── 2) Equipment selector ──────────────────────────────────────── */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">เลือกอุปกรณ์</h2>
          {dirty ? (
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-800 ring-1 ring-amber-200 ring-inset">
              ยังไม่บันทึก
            </span>
          ) : null}
        </div>

        <div className="mt-3 grid gap-3 md:grid-cols-[2fr_2fr_1fr]">
          <div>
            <label htmlFor="panel-select" className="block text-xs font-medium text-slate-700">
              แผงโซลาร์
            </label>
            <select
              id="panel-select"
              value={panelId}
              onChange={(event) => setPanelId(event.target.value)}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900 shadow-sm focus:border-brand-400 focus:ring-2 focus:ring-brand-200 focus:outline-none"
            >
              {panelOptions.length === 0 ? <option value="">— ไม่มีแผงในระบบ —</option> : null}
              {panelOptions.map((panel) => (
                <option key={panel.id} value={panel.id}>
                  {panel.brand} {panel.model} · {formatNumber(panel.wp, 0)} Wp · {formatBaht(panel.priceBaht)}
                  {panel.isActive ? "" : " (ปิดใช้งาน)"}
                </option>
              ))}
            </select>
            {fieldErrors.panelId ? (
              <p className="mt-1 text-xs text-red-600">{fieldErrors.panelId}</p>
            ) : null}
          </div>

          <div>
            <label htmlFor="inverter-select" className="block text-xs font-medium text-slate-700">
              อินเวอร์เตอร์
            </label>
            <select
              id="inverter-select"
              value={inverterId}
              onChange={(event) => setInverterId(event.target.value)}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900 shadow-sm focus:border-brand-400 focus:ring-2 focus:ring-brand-200 focus:outline-none"
            >
              {inverterOptions.length === 0 ? <option value="">— ไม่มีอินเวอร์เตอร์ในระบบ —</option> : null}
              {inverterOptions.map((inverter) => (
                <option key={inverter.id} value={inverter.id}>
                  {inverter.brand} {inverter.model} · {formatNumber(inverter.kwAc, 1)} kW ·{" "}
                  {formatBaht(inverter.priceBaht)}
                  {inverter.isActive ? "" : " (ปิดใช้งาน)"}
                </option>
              ))}
            </select>
            {fieldErrors.inverterId ? (
              <p className="mt-1 text-xs text-red-600">{fieldErrors.inverterId}</p>
            ) : null}
          </div>

          <div>
            <label htmlFor="inverter-count" className="block text-xs font-medium text-slate-700">
              จำนวนอินเวอร์เตอร์
            </label>
            <input
              id="inverter-count"
              type="number"
              min={1}
              max={100}
              step={1}
              value={inverterCount}
              onChange={(event) => setInverterCount(event.target.value)}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900 shadow-sm focus:border-brand-400 focus:ring-2 focus:ring-brand-200 focus:outline-none"
            />
            {!Number.isFinite(count) || count < 1 ? (
              <p className="mt-1 text-xs text-red-600">จำนวนต้องเป็นอย่างน้อย 1 ตัว</p>
            ) : null}
          </div>
        </div>

        {/* DC/AC ratio + แถบสี */}
        <div className="mt-4 rounded-lg bg-slate-50 px-3 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500">DC/AC Ratio</span>
              <span className="text-base font-semibold text-slate-900">
                {preview ? formatNumber(preview.panels.dcAcRatio, 2) : "—"}
              </span>
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset",
                  tone.badge,
                )}
              >
                {preview ? tone.label : "ยังไม่มีข้อมูล"}
              </span>
            </div>
            <span className="text-xs text-slate-500">
              kWp {preview ? formatNumber(preview.panels.actualKwp, 2) : "—"} ÷ AC{" "}
              {preview ? formatNumber(preview.panels.totalInverterKw, 0) : "—"} kW
            </span>
          </div>

          <div className="mt-2">
            <DcAcBar
              ratio={preview?.panels.dcAcRatio ?? 0}
              min={settings.dcAcRatioMin}
              max={settings.dcAcRatioMax}
              tone={tone.bar}
            />
          </div>

          {preview?.panels.warning ? (
            <p className="mt-2 flex items-start gap-1.5 text-xs text-amber-800">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              {preview.panels.warning} — แนะนำให้ปรับรุ่น/จำนวนอินเวอร์เตอร์ให้ DC/AC อยู่ระหว่าง{" "}
              {settings.dcAcRatioMin.toFixed(2)}–{settings.dcAcRatioMax.toFixed(2)}
            </p>
          ) : null}
        </div>

        {preview && preview.warnings.length > 0 ? (
          <ul className="mt-3 space-y-1 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
            {preview.warnings.map((warning) => (
              <li key={warning}>• {warning}</li>
            ))}
          </ul>
        ) : null}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-500">
            บันทึกแล้วระบบจะคำนวณผลใหม่และเก็บผลการคำนวณไว้กับโครงการ
          </p>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving || !dirty || !preview}
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-brand-600 px-3.5 text-sm font-medium text-white transition-colors hover:bg-brand-700 disabled:pointer-events-none disabled:opacity-50"
          >
            <Save className="size-4" aria-hidden />
            {saving ? "กำลังบันทึก..." : "บันทึกอุปกรณ์"}
          </button>
        </div>
      </section>

      {/* ── 3) EPC vs PPA ───────────────────────────────────────────────── */}
      <section>
        <h2 className="mb-2 text-sm font-semibold text-slate-900">เปรียบเทียบ EPC vs PPA</h2>

        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">EPC (ซื้อขาด)</h3>
              <span className="text-xs text-slate-400">ลูกค้าลงทุนเอง</span>
            </div>

            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">ต้นทุน</dt>
                <dd className="tabular-nums text-slate-800">
                  {preview ? formatBaht(preview.epc.costBaht) : "—"}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">ราคาขาย (รวม margin {formatNumber(settings.epcMarginPct, 0)}%)</dt>
                <dd className="tabular-nums font-medium text-slate-900">
                  {preview ? formatBaht(preview.epc.sellingPriceBaht) : "—"}
                </dd>
              </div>
              <div className="flex justify-between gap-3 border-t border-slate-100 pt-2">
                <dt className="text-slate-500">ระยะคืนทุน</dt>
                <dd className="font-semibold text-slate-900">
                  {preview?.epc.paybackYears != null
                    ? `${formatNumber(preview.epc.paybackYears, 1)} ปี`
                    : "—"}
                </dd>
              </div>
            </dl>
          </div>

          <div className="rounded-xl border border-brand-200 bg-brand-50/40 p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">PPA (ไม่ลงทุน)</h3>
              <span className="text-xs text-brand-700">
                สัญญา {formatNumber(settings.ppaTermYears, 0)} ปี · ลด {formatNumber(settings.ppaDiscountPct, 0)}%
              </span>
            </div>

            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">ส่วนลดที่ลูกค้าได้</dt>
                <dd className="tabular-nums text-slate-800">
                  {preview ? `${formatNumber(preview.ppa.discountPct, 0)}%` : "—"}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">ประหยัดปีแรก</dt>
                <dd className="tabular-nums font-medium text-slate-900">
                  {preview ? formatBaht(preview.ppa.customerSavingYear1Baht) : "—"}
                </dd>
              </div>
              <div className="flex justify-between gap-3 border-t border-brand-100 pt-2">
                <dt className="text-slate-500">รวมตลอดสัญญา</dt>
                <dd className="font-semibold text-slate-900">
                  {preview ? formatBaht(preview.ppa.customerSavingTotalBaht) : "—"}
                </dd>
              </div>
            </dl>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <p className="flex items-start gap-1.5 text-xs text-slate-500">
            <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            ค่า PPA คำนวณจากส่วนลด {formatNumber(settings.ppaDiscountPct, 0)}% ของเงินที่ประหยัดได้ โดยผลผลิตลดลง{" "}
            {formatNumber(settings.annualDegradationPct, 1)}%/ปี และค่า Demand คงที่
          </p>
          <Link
            href={quotationHref}
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-slate-900 px-3.5 text-sm font-medium text-white transition-colors hover:bg-slate-800"
          >
            ดูใบเสนอราคา &amp; BOQ
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
      </section>
      {/* ── 4) Bonus 1: ความคุ้มค่า PPA ฝั่งบริษัท ───────────────────────── */}
      {ppaFinance ? (
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                วิเคราะห์ความคุ้มค่า PPA ฝั่งบริษัท
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                คิดลด NPV 7% · O&amp;M 0.4 บาท/W/ปี · ประกัน 0.3%/ปี · เปลี่ยนอินเวอร์เตอร์ปีที่ 12 (3 บาท/W)
              </p>
            </div>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
              เงินลงทุน {formatBaht(ppaFinance.capex)}
            </span>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <SummaryCard
              label="IRR โครงการ"
              value={ppaFinance.irrPct !== null ? `${formatNumber(ppaFinance.irrPct, 2)}%` : "—"}
            />
            <SummaryCard
              label="NPV (คิดลด 7%)"
              value={formatBaht(ppaFinance.npv)}
            />
            <SummaryCard
              label="ระยะคืนทุนฝั่งบริษัท"
              value={
                ppaFinance.paybackYears !== null
                  ? `${formatNumber(ppaFinance.paybackYears, 1)} ปี`
                  : "ไม่คืนทุน"
              }
            />
            <SummaryCard
              label="กำไรสุทธิตลอดสัญญา"
              value={formatBaht(ppaFinance.totalNetProfit)}
            />
          </div>
        </section>
      ) : null}

      {/* ── 5) Bonus 2: กราฟเทียบค่าไฟก่อน-หลังติดตั้ง ───────────────────── */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3">
          <h2 className="text-sm font-semibold text-slate-900">
            เปรียบเทียบค่าไฟก่อนและหลังติดตั้งโซลาร์ (รายเดือน)
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            ประมาณการค่าไฟ TOU ก่อน VAT อัปเดตตามอุปกรณ์ที่เลือก
          </p>
        </div>
        <BeforeAfterBillChart data={beforeAfterData} />
      </section>
    </div>
  );
}
