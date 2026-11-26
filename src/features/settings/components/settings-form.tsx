"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, RotateCcw, Save } from "lucide-react";

import { Button } from "@/components/ui/button";
import { FormField, Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { apiRequest, ClientApiError, zodErrorsToFields } from "@/lib/client-api";
import { formatThaiDate } from "@/lib/utils";

import { DEFAULT_SETTINGS } from "../defaults";
import { solarSettingsUpdateSchema } from "../schemas";
import {
  CALCULATOR_SETTING_KEYS,
  type CalculatorSettingKey,
  type SolarSettingsDto,
} from "../types";

type FieldDef = {
  key: CalculatorSettingKey;
  label: string;
  unit?: string;
  step?: string;
  hint?: string;
};

type GroupDef = {
  id: string;
  title: string;
  description: string;
  fields: FieldDef[];
};

/** จัดกลุ่ม 22 ค่าตามที่ใช้ในสูตร (ตรงกับหัวข้อใน docs/calculation-spec.md) */
const GROUPS: GroupDef[] = [
  {
    id: "sizing",
    title: "ขนาดระบบและกำลังผลิต",
    description: "ใช้หาขนาดระบบที่แนะนำ จำนวนแผง และตรวจ DC/AC ratio",
    fields: [
      { key: "peakSunHours", label: "Peak Sun Hours", unit: "ชม./วัน", step: "0.1" },
      { key: "productionDaysPerYear", label: "จำนวนวันผลิตไฟ", unit: "วัน/ปี", step: "1" },
      { key: "annualDegradationPct", label: "แผงเสื่อมสภาพ", unit: "%/ปี", step: "0.1" },
      { key: "workingDaysPerYear", label: "วันทำงาน", unit: "วัน/ปี", step: "1" },
      { key: "workingUsageRatio", label: "สัดส่วนใช้ไฟช่วงทำงาน", unit: "0–1", step: "0.01" },
      { key: "workingHoursPerDay", label: "ชั่วโมงทำงาน", unit: "ชม./วัน", step: "0.5" },
      { key: "workingHourUtilization", label: "สัดส่วนชั่วโมงใช้ไฟเต็ม", unit: "0–1", step: "0.01" },
      { key: "solarCoverageRatio", label: "สัดส่วนภาระที่ระบบชดเชย", unit: "0–1", step: "0.01" },
      { key: "minSystemKw", label: "ขนาดระบบขั้นต่ำ", unit: "kW", step: "1" },
      { key: "dcAcRatioMin", label: "DC/AC ต่ำสุด", unit: "ratio", step: "0.01" },
      { key: "dcAcRatioMax", label: "DC/AC สูงสุด", unit: "ratio", step: "0.01" },
    ],
  },
  {
    id: "tariff",
    title: "อัตราค่าไฟ TOU",
    description: "ใช้คำนวณมูลค่าไฟที่ประหยัดได้และค่า Demand ที่ลดลง",
    fields: [
      {
        key: "peakEnergyRateBahtPerKwh",
        label: "ค่าไฟช่วง Peak",
        unit: "บาท/kWh",
        step: "0.0001",
      },
      {
        key: "offPeakEnergyRateBahtPerKwh",
        label: "ค่าไฟช่วง Off-Peak",
        unit: "บาท/kWh",
        step: "0.0001",
      },
      { key: "ftRateBahtPerKwh", label: "ค่า Ft", unit: "บาท/kWh", step: "0.0001" },
      { key: "demandChargeBahtPerKw", label: "ค่า Demand", unit: "บาท/kW/เดือน", step: "0.01" },
      { key: "peakUsageSharePct", label: "สัดส่วนการใช้ไฟช่วง Peak", unit: "%", step: "1" },
      { key: "demandOffsetRatio", label: "สัดส่วน kWp ที่ลด demand", unit: "0–1", step: "0.01" },
    ],
  },
  {
    id: "epc",
    title: "ต้นทุน EPC",
    description: "ใช้คำนวณต้นทุน ราคาขาย และระยะคืนทุนของทางเลือกซื้อขาด",
    fields: [
      { key: "epcCostPerWp", label: "ต้นทุน EPC", unit: "บาท/Wp", step: "0.1" },
      { key: "epcMarginPct", label: "Margin", unit: "%", step: "0.1" },
    ],
  },
  {
    id: "ppa",
    title: "เงื่อนไข PPA",
    description: "ใช้คำนวณส่วนลดที่ลูกค้าได้รับตลอดอายุสัญญา",
    fields: [
      { key: "ppaTermYears", label: "อายุสัญญา", unit: "ปี", step: "1" },
      { key: "ppaDiscountPct", label: "ส่วนลดให้ลูกค้า", unit: "%", step: "0.1" },
      {
        key: "demandSavingDegradationPct",
        label: "ค่า Demand ลดลงต่อปี",
        unit: "%/ปี",
        step: "0.1",
        hint: "0 = ค่า Demand คงที่ทุกปี",
      },
    ],
  },
];

type Values = Record<CalculatorSettingKey, string>;

function toValues(source: SolarSettingsDto): Values {
  const values = {} as Values;
  for (const key of CALCULATOR_SETTING_KEYS) {
    values[key] = String(source[key]);
  }
  return values;
}

/**
 * ฟอร์มตั้งค่าสูตรคำนวณ
 * - แบ่งกลุ่มตามสูตร: ขนาดระบบ / ค่าไฟ TOU / EPC / PPA
 * - บันทึกผ่าน PUT /api/settings, คืนค่าเริ่มต้นผ่าน POST /api/settings/reset
 * - แสดงค่าเริ่มต้นของทุกช่อง เพื่อให้รู้ว่าค่าปัจจุบันเบี่ยงไปจาก default หรือไม่
 */
export function SettingsForm() {
  const [values, setValues] = useState<Values | null>(null);
  const [initial, setInitial] = useState<Values | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);

  const applySettings = useCallback((dto: SolarSettingsDto) => {
    const next = toValues(dto);
    setValues(next);
    setInitial(next);
    setUpdatedAt(dto.updatedAt);
  }, []);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const dto = await apiRequest<SolarSettingsDto>("/api/settings");
      applySettings(dto);
    } catch (error) {
      setLoadError(
        error instanceof ClientApiError ? error.message : "โหลดค่าตั้งต้นไม่สำเร็จ",
      );
    }
  }, [applySettings]);

  useEffect(() => {
    void load();
  }, [load]);

  const dirty = useMemo(() => {
    if (!values || !initial) return false;
    return CALCULATOR_SETTING_KEYS.some((key) => values[key] !== initial[key]);
  }, [values, initial]);

  const setValue = (key: CalculatorSettingKey, value: string) => {
    setValues((prev) => (prev ? { ...prev, [key]: value } : prev));
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleSave = async () => {
    if (!values) return;
    setBanner(null);

    const payload = {} as Record<CalculatorSettingKey, number>;
    const numericErrors: Record<string, string> = {};

    for (const key of CALCULATOR_SETTING_KEYS) {
      const raw = values[key].trim();
      const parsed = raw === "" ? Number.NaN : Number(raw);
      if (!Number.isFinite(parsed)) {
        numericErrors[key] = "กรุณากรอกเป็นตัวเลข";
        continue;
      }
      payload[key] = parsed;
    }

    if (Object.keys(numericErrors).length > 0) {
      setErrors(numericErrors);
      setBanner({ tone: "error", text: "มีช่องที่ยังไม่ได้กรอกหรือกรอกไม่ใช่ตัวเลข" });
      return;
    }

    // ตรวจด้วย schema ชุดเดียวกับ API (ขอบเขตค่า + ความสอดคล้องระหว่างช่อง)
    const parsed = solarSettingsUpdateSchema.safeParse(payload);
    if (!parsed.success) {
      setErrors(zodErrorsToFields(parsed.error));
      setBanner({ tone: "error", text: "ค่าไม่ผ่านเงื่อนไข กรุณาตรวจสอบช่องที่แจ้งเตือน" });
      return;
    }

    setSaving(true);
    try {
      const dto = await apiRequest<SolarSettingsDto>("/api/settings", {
        method: "PUT",
        body: JSON.stringify(parsed.data),
      });
      applySettings(dto);
      setErrors({});
      setBanner({ tone: "success", text: "บันทึกค่าสูตรคำนวณแล้ว" });
    } catch (error) {
      if (error instanceof ClientApiError) {
        setErrors(error.fieldMessages);
        setBanner({ tone: "error", text: error.message });
      } else {
        setBanner({ tone: "error", text: "บันทึกไม่สำเร็จ กรุณาลองใหม่" });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setResetting(true);
    setBanner(null);

    try {
      const dto = await apiRequest<SolarSettingsDto>("/api/settings/reset", { method: "POST" });
      applySettings(dto);
      setErrors({});
      setResetOpen(false);
      setBanner({ tone: "success", text: "คืนค่าเริ่มต้นของสูตรคำนวณแล้ว" });
    } catch (error) {
      setBanner({
        tone: "error",
        text: error instanceof ClientApiError ? error.message : "คืนค่าเริ่มต้นไม่สำเร็จ",
      });
    } finally {
      setResetting(false);
    }
  };

  if (loadError) {
    return (
      <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
        <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
        <div>
          <p>{loadError}</p>
          <button
            type="button"
            onClick={() => void load()}
            className="mt-2 text-xs underline underline-offset-2"
          >
            ลองอีกครั้ง
          </button>
        </div>
      </div>
    );
  }

  if (!values) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-500">
        กำลังโหลดค่าตั้งต้น...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div className="text-sm text-slate-600">
          {updatedAt ? (
            <>
              แก้ไขล่าสุด {formatThaiDate(updatedAt)}{" "}
              <span className="text-slate-400">
                ({new Intl.DateTimeFormat("th-TH", { timeStyle: "short" }).format(new Date(updatedAt))})
              </span>
            </>
          ) : (
            "ยังไม่เคยบันทึก"
          )}
          {dirty ? (
            <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-800 ring-1 ring-amber-200 ring-inset">
              มีการแก้ไขที่ยังไม่บันทึก
            </span>
          ) : null}
        </div>

        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setResetOpen(true)} disabled={saving}>
            <RotateCcw className="size-4" aria-hidden />
            คืนค่าเริ่มต้น
          </Button>
          <Button onClick={() => void handleSave()} disabled={saving || !dirty}>
            <Save className="size-4" aria-hidden />
            {saving ? "กำลังบันทึก..." : "บันทึก"}
          </Button>
        </div>
      </div>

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
        </div>
      ) : null}

      {GROUPS.map((group) => (
        <section key={group.id} className="rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-4 py-3">
            <h2 className="text-sm font-semibold text-slate-900">{group.title}</h2>
            <p className="mt-0.5 text-xs text-slate-500">{group.description}</p>
          </div>

          <div className="grid gap-4 px-4 py-4 sm:grid-cols-2 lg:grid-cols-3">
            {group.fields.map((field) => {
              const id = `setting-${field.key}`;
              const defaultValue = DEFAULT_SETTINGS[field.key];
              const isChanged = values[field.key] !== String(defaultValue);

              return (
                <FormField
                  key={field.key}
                  id={id}
                  label={field.unit ? `${field.label} (${field.unit})` : field.label}
                  error={errors[field.key]}
                  hint={
                    field.hint ??
                    `ค่าเริ่มต้น: ${defaultValue}${isChanged ? " • กำลังใช้ค่าที่แก้ไข" : ""}`
                  }
                >
                  <Input
                    id={id}
                    type="number"
                    step={field.step ?? "any"}
                    inputMode="decimal"
                    value={values[field.key]}
                    onChange={(event) => setValue(field.key, event.target.value)}
                    invalid={Boolean(errors[field.key])}
                  />
                </FormField>
              );
            })}
          </div>
        </section>
      ))}

      <p className="text-xs text-slate-400">
        ค่าเหล่านี้ใช้คำนวณขนาดระบบและราคาเสนอขาย — เมื่อแก้ไขแล้วจะมีผลกับการคำนวณครั้งถัดไป
        โดยไม่ย้อนไปเปลี่ยนผลลัพธ์ของโครงการที่บันทึกไว้แล้ว
      </p>

      <Modal
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="คืนค่าเริ่มต้นของสูตรคำนวณ"
        description="ค่าที่แก้ไขไว้ทั้งหมดจะถูกตั้งกลับเป็นค่าเริ่มต้นของระบบ"
        footer={
          <>
            <Button variant="secondary" onClick={() => setResetOpen(false)} disabled={resetting}>
              ยกเลิก
            </Button>
            <Button variant="danger" onClick={() => void handleReset()} disabled={resetting}>
              {resetting ? "กำลังคืนค่า..." : "ยืนยันคืนค่าเริ่มต้น"}
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          ค่าที่แก้ไขไว้ (เช่น ค่าไฟ TOU, margin EPC, ส่วนลด PPA) จะถูกเขียนทับด้วยค่าเริ่มต้นทันที
          และไม่สามารถย้อนกลับได้ — ข้อมูลบริษัทและเงื่อนไขใบเสนอราคาจะไม่ถูกแตะต้อง
        </p>
      </Modal>
    </div>
  );
}
