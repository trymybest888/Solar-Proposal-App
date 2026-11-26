"use client";

import { useEffect, useState } from "react";
import { AlertCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { FormField, Input, Select } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { apiRequest, ClientApiError, zodErrorsToFields } from "@/lib/client-api";

import { equipmentInputSchema } from "../schemas";
import { EQUIPMENT_CATEGORY_LABEL, type EquipmentCategoryValue, type EquipmentListItem } from "../types";

/**
 * ฟอร์มเพิ่ม/แก้ไขอุปกรณ์ (Modal)
 * - ฟิลด์เปลี่ยนตามชนิด: PANEL ใช้ wp/areaM2, INVERTER ใช้ kwAc/phases
 * - ตรวจฝั่ง client ด้วย `equipmentInputSchema` (ชุดเดียวกับ API) → ข้อความภาษาไทย
 * - ราคา/กำลังไฟติดลบถูกปฏิเสธทั้ง client และ server
 */

type FormState = {
  code: string;
  brand: string;
  model: string;
  wp: string;
  areaM2: string;
  kwAc: string;
  phases: "1" | "3";
  priceBaht: string;
  datasheetUrl: string;
  note: string;
  isDefault: boolean;
  isActive: boolean;
};

const EMPTY_FORM: FormState = {
  code: "",
  brand: "",
  model: "",
  wp: "",
  areaM2: "",
  kwAc: "",
  phases: "3",
  priceBaht: "",
  datasheetUrl: "",
  note: "",
  isDefault: false,
  isActive: true,
};

function toFormState(item: EquipmentListItem): FormState {
  return {
    code: item.code,
    brand: item.brand,
    model: item.model,
    wp: item.wp === null ? "" : String(item.wp),
    areaM2: item.areaM2 === null ? "" : String(item.areaM2),
    kwAc: item.kwAc === null ? "" : String(item.kwAc),
    phases: item.phases === 1 ? "1" : "3",
    priceBaht: String(item.priceBaht),
    datasheetUrl: item.datasheetUrl ?? "",
    note: item.note ?? "",
    isDefault: item.isDefault,
    isActive: item.isActive,
  };
}

/** แปลงข้อความเป็นตัวเลข (ตัด comma) — คืน NaN ถ้ากรอกไม่ใช่ตัวเลข */
function toNumber(raw: string): number {
  const cleaned = raw.trim().replace(/,/g, "");
  if (!cleaned) return Number.NaN;
  return Number(cleaned);
}

export function EquipmentFormModal({
  open,
  category,
  item,
  onClose,
  onSaved,
}: {
  open: boolean;
  category: EquipmentCategoryValue;
  item: EquipmentListItem | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const formId = "equipment-form";

  // เตรียมค่าในฟอร์มทุกครั้งที่เปิด (เพิ่มใหม่ = ว่าง, แก้ไข = ค่าปัจจุบัน)
  useEffect(() => {
    if (!open) return;
    setForm(item ? toFormState(item) : { ...EMPTY_FORM });
    setErrors({});
    setGeneralError(null);
  }, [open, item]);

  const setField = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setGeneralError(null);

    const priceBaht = toNumber(form.priceBaht);
    const numericErrors: Record<string, string> = {};

    if (!Number.isFinite(priceBaht)) numericErrors.priceBaht = "กรุณากรอกราคาเป็นตัวเลข";

    const shared = {
      code: form.code.trim(),
      brand: form.brand.trim(),
      model: form.model.trim(),
      priceBaht,
      isDefault: form.isDefault,
      isActive: form.isActive,
      datasheetUrl: form.datasheetUrl.trim() || undefined,
      note: form.note.trim() || undefined,
    };

    let payload: unknown;

    if (category === "PANEL") {
      const wp = toNumber(form.wp);
      const areaM2 = toNumber(form.areaM2);

      if (!Number.isFinite(wp)) numericErrors.wp = "กรุณากรอกกำลังแผง (Wp) เป็นตัวเลข";
      if (!Number.isFinite(areaM2)) numericErrors.areaM2 = "กรุณากรอกพื้นที่ต่อแผงเป็นตัวเลข";

      payload = { ...shared, category: "PANEL", wp, areaM2 };
    } else {
      const kwAc = toNumber(form.kwAc);
      if (!Number.isFinite(kwAc)) numericErrors.kwAc = "กรุณากรอกกำลัง AC (kW) เป็นตัวเลข";

      payload = { ...shared, category: "INVERTER", kwAc, phases: Number(form.phases) };
    }

    if (Object.keys(numericErrors).length > 0) {
      setErrors(numericErrors);
      return;
    }

    // ตรวจด้วย schema ชุดเดียวกับ API (กันค่าติดลบ/ทศนิยมผิด/รหัสผิดรูปแบบ)
    const parsed = equipmentInputSchema.safeParse(payload);
    if (!parsed.success) {
      setErrors(zodErrorsToFields(parsed.error));
      return;
    }

    setSubmitting(true);
    try {
      if (item) {
        await apiRequest(`/api/equipment/${item.id}`, {
          method: "PUT",
          body: JSON.stringify(parsed.data),
        });
        onSaved(`บันทึกการแก้ไข ${parsed.data.code} แล้ว`);
      } else {
        await apiRequest("/api/equipment", {
          method: "POST",
          body: JSON.stringify(parsed.data),
        });
        onSaved(`เพิ่มอุปกรณ์ ${parsed.data.code} แล้ว`);
      }
      onClose();
    } catch (error) {
      if (error instanceof ClientApiError) {
        setErrors(error.fieldMessages);
        setGeneralError(error.message);
      } else {
        setGeneralError("บันทึกไม่สำเร็จ กรุณาลองใหม่อีกครั้ง");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={item ? `แก้ไขอุปกรณ์ ${item.code}` : `เพิ่ม${EQUIPMENT_CATEGORY_LABEL[category]}`}
      description={
        category === "PANEL"
          ? "กรอกสเปกแผงและราคาต่อหน่วย (ราคาต้องไม่ติดลบ)"
          : "กรอกกำลัง AC และจำนวนเฟส (กำลังต้องมากกว่า 0)"
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            ยกเลิก
          </Button>
          <Button type="submit" form={formId} disabled={submitting}>
            {submitting ? "กำลังบันทึก..." : item ? "บันทึกการแก้ไข" : "เพิ่มอุปกรณ์"}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="space-y-4" noValidate>
        {generalError ? (
          <div className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>{generalError}</span>
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField id="code" label="รหัสอุปกรณ์" required error={errors.code} hint="เช่น P-630, I-40">
            <Input
              id="code"
              value={form.code}
              onChange={(event) => setField("code", event.target.value)}
              placeholder="P-630"
              invalid={Boolean(errors.code)}
              autoComplete="off"
            />
          </FormField>

          <FormField id="brand" label="ยี่ห้อ" required error={errors.brand}>
            <Input
              id="brand"
              value={form.brand}
              onChange={(event) => setField("brand", event.target.value)}
              placeholder="BrightCell"
              invalid={Boolean(errors.brand)}
            />
          </FormField>

          <FormField id="model" label="รุ่น" required error={errors.model}>
            <Input
              id="model"
              value={form.model}
              onChange={(event) => setField("model", event.target.value)}
              placeholder="BC-630N"
              invalid={Boolean(errors.model)}
            />
          </FormField>

          {category === "PANEL" ? (
            <>
              <FormField id="wp" label="กำลังแผง (Wp)" required error={errors.wp}>
                <Input
                  id="wp"
                  type="number"
                  min={1}
                  step={1}
                  inputMode="numeric"
                  value={form.wp}
                  onChange={(event) => setField("wp", event.target.value)}
                  placeholder="630"
                  invalid={Boolean(errors.wp)}
                />
              </FormField>

              <FormField id="areaM2" label="พื้นที่ต่อแผง (ตร.ม.)" required error={errors.areaM2}>
                <Input
                  id="areaM2"
                  type="number"
                  min={0.01}
                  step={0.01}
                  value={form.areaM2}
                  onChange={(event) => setField("areaM2", event.target.value)}
                  placeholder="3.1"
                  invalid={Boolean(errors.areaM2)}
                />
              </FormField>
            </>
          ) : (
            <>
              <FormField id="kwAc" label="กำลัง AC (kW)" required error={errors.kwAc}>
                <Input
                  id="kwAc"
                  type="number"
                  min={0.1}
                  step={0.1}
                  value={form.kwAc}
                  onChange={(event) => setField("kwAc", event.target.value)}
                  placeholder="40"
                  invalid={Boolean(errors.kwAc)}
                />
              </FormField>

              <FormField id="phases" label="จำนวนเฟส" error={errors.phases}>
                <Select
                  id="phases"
                  value={form.phases}
                  onChange={(event) => setField("phases", event.target.value as "1" | "3")}
                >
                  <option value="1">1 เฟส</option>
                  <option value="3">3 เฟส</option>
                </Select>
              </FormField>
            </>
          )}

          <FormField
            id="priceBaht"
            label="ราคาต่อหน่วย (บาท)"
            required
            error={errors.priceBaht}
            hint="ต้องไม่ติดลบ"
          >
            <Input
              id="priceBaht"
              type="number"
              min={0}
              step={0.01}
              value={form.priceBaht}
              onChange={(event) => setField("priceBaht", event.target.value)}
              placeholder="3500"
              invalid={Boolean(errors.priceBaht)}
            />
          </FormField>

          <FormField id="datasheetUrl" label="ลิงก์ datasheet" error={errors.datasheetUrl}>
            <Input
              id="datasheetUrl"
              value={form.datasheetUrl}
              onChange={(event) => setField("datasheetUrl", event.target.value)}
              placeholder="https://..."
              invalid={Boolean(errors.datasheetUrl)}
            />
          </FormField>
        </div>

        <FormField id="note" label="หมายเหตุ" error={errors.note}>
          <Input
            id="note"
            value={form.note}
            onChange={(event) => setField("note", event.target.value)}
            placeholder="เช่น ราคารวม VAT / ของพร้อมส่ง"
            invalid={Boolean(errors.note)}
          />
        </FormField>

        <div className="space-y-2 rounded-lg bg-slate-50 px-3 py-2.5">
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              className="size-4 rounded border-slate-300 text-brand-600 focus:ring-brand-300"
              checked={form.isDefault}
              onChange={(event) => setField("isDefault", event.target.checked)}
            />
            ตั้งเป็นตัวเลือกเริ่มต้น (มีได้ 1 รายการต่อชนิด)
          </label>

          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              className="size-4 rounded border-slate-300 text-brand-600 focus:ring-brand-300"
              checked={form.isActive}
              onChange={(event) => setField("isActive", event.target.checked)}
            />
            เปิดใช้งาน (ปิดเพื่อซ่อนจากตัวเลือกในโครงการ)
          </label>
        </div>
      </form>
    </Modal>
  );
}
