"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { apiRequest, ClientApiError } from "@/lib/client-api";
import { formatBaht, formatNumber } from "@/lib/utils";

import {
  EQUIPMENT_CATEGORIES,
  EQUIPMENT_CATEGORY_LABEL,
  type EquipmentCategoryValue,
  type EquipmentListItem,
} from "../types";
import { EquipmentFormModal } from "./equipment-form-modal";

type Banner = { tone: "success" | "error"; text: string };

/**
 * หน้าจัดการอุปกรณ์
 * - แท็บแยก "แผงโซลาร์" / "อินเวอร์เตอร์" พร้อมจำนวนรายการ
 * - ค้นหา + เพิ่ม/แก้ไขผ่าน Modal + ลบพร้อมยืนยัน
 * - ข้อมูลทั้งหมดมาจาก REST API (`/api/equipment`)
 */
export function EquipmentManager() {
  const [items, setItems] = useState<EquipmentListItem[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<EquipmentCategoryValue>("PANEL");
  const [search, setSearch] = useState("");
  const [banner, setBanner] = useState<Banner | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<EquipmentListItem | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<EquipmentListItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const data = await apiRequest<EquipmentListItem[]>("/api/equipment?includeInactive=true");
      setItems(data);
    } catch (error) {
      setItems([]);
      setLoadError(
        error instanceof ClientApiError ? error.message : "โหลดรายการอุปกรณ์ไม่สำเร็จ",
      );
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const counts = useMemo(() => {
    const list = items ?? [];
    return {
      PANEL: list.filter((item) => item.category === "PANEL").length,
      INVERTER: list.filter((item) => item.category === "INVERTER").length,
    };
  }, [items]);

  const filtered = useMemo(() => {
    const list = items ?? [];
    const term = search.trim().toLowerCase();

    return list.filter((item) => {
      if (item.category !== tab) return false;
      if (!term) return true;
      return [item.code, item.brand, item.model].some((value) =>
        value.toLowerCase().includes(term),
      );
    });
  }, [items, tab, search]);

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (item: EquipmentListItem) => {
    setEditing(item);
    setFormOpen(true);
  };

  const handleSaved = (message: string) => {
    setBanner({ tone: "success", text: message });
    void load();
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;

    setDeleting(true);
    setDeleteError(null);

    try {
      await apiRequest(`/api/equipment/${deleteTarget.id}`, { method: "DELETE" });
      setBanner({ tone: "success", text: `ลบอุปกรณ์ ${deleteTarget.code} แล้ว` });
      setDeleteTarget(null);
      await load();
    } catch (error) {
      setDeleteError(
        error instanceof ClientApiError ? error.message : "ลบอุปกรณ์ไม่สำเร็จ กรุณาลองใหม่",
      );
    } finally {
      setDeleting(false);
    }
  };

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
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-xs underline underline-offset-2"
          >
            ปิด
          </button>
        </div>
      ) : null}

      <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div className="flex gap-1 rounded-lg bg-slate-100 p-1">
            {EQUIPMENT_CATEGORIES.map((category) => {
              const active = tab === category;
              return (
                <button
                  key={category}
                  type="button"
                  onClick={() => setTab(category)}
                  aria-pressed={active}
                  className={
                    active
                      ? "rounded-md bg-white px-3 py-1.5 text-sm font-medium text-slate-900 shadow-sm"
                      : "rounded-md px-3 py-1.5 text-sm text-slate-600 hover:text-slate-900"
                  }
                >
                  {EQUIPMENT_CATEGORY_LABEL[category]}
                  <span className="ml-1.5 text-xs text-slate-400">{counts[category]}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-1 items-center justify-end gap-2">
            <div className="relative w-full max-w-xs">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-slate-400"
                aria-hidden
              />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="ค้นหารหัส / ยี่ห้อ / รุ่น"
                className="pl-8"
                aria-label="ค้นหาอุปกรณ์"
              />
            </div>

            <Button variant="secondary" size="md" onClick={() => void load()} aria-label="โหลดใหม่">
              <RefreshCw className="size-4" aria-hidden />
            </Button>

            <Button onClick={openCreate}>
              <Plus className="size-4" aria-hidden />
              เพิ่ม{EQUIPMENT_CATEGORY_LABEL[tab]}
            </Button>
          </div>
        </div>

        {loadError ? (
          <div className="flex items-start gap-2 border-b border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>{loadError}</span>
          </div>
        ) : null}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                <th className="px-4 py-2 font-medium">รหัส</th>
                <th className="px-4 py-2 font-medium">ยี่ห้อ / รุ่น</th>
                <th className="px-4 py-2 font-medium">สเปก</th>
                <th className="px-4 py-2 text-right font-medium">ราคา/หน่วย</th>
                <th className="px-4 py-2 font-medium">สถานะ</th>
                <th className="px-4 py-2 text-right font-medium">จัดการ</th>
              </tr>
            </thead>

            <tbody>
              {items === null ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    กำลังโหลดข้อมูล...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    {search
                      ? `ไม่พบ${EQUIPMENT_CATEGORY_LABEL[tab]}ที่ตรงกับ "${search}"`
                      : `ยังไม่มี${EQUIPMENT_CATEGORY_LABEL[tab]}ในระบบ — กดปุ่มด้านบนเพื่อเพิ่ม`}
                  </td>
                </tr>
              ) : (
                filtered.map((item) => (
                  <tr
                    key={item.id}
                    className="border-b border-slate-100 last:border-0 hover:bg-slate-50/60"
                  >
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-700">{item.code}</td>
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-slate-900">{item.brand}</div>
                      <div className="text-xs text-slate-500">{item.model}</div>
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">
                      {item.category === "PANEL" ? (
                        <>
                          {formatNumber(item.wp, 0)} Wp
                          <span className="text-slate-400"> · </span>
                          {formatNumber(item.areaM2, 2)} ตร.ม.
                        </>
                      ) : (
                        <>
                          {formatNumber(item.kwAc, 1)} kW
                          <span className="text-slate-400"> · </span>
                          {item.phases ?? "-"} เฟส
                        </>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-slate-900">
                      {formatBaht(item.priceBaht)}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex flex-wrap gap-1">
                        {item.isDefault ? <Badge tone="brand">ค่าเริ่มต้น</Badge> : null}
                        {item.isActive ? (
                          <Badge tone="success">ใช้งาน</Badge>
                        ) : (
                          <Badge tone="neutral">ปิดใช้งาน</Badge>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openEdit(item)}
                          aria-label={`แก้ไข ${item.code}`}
                        >
                          <Pencil className="size-3.5" aria-hidden />
                          แก้ไข
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-red-600 hover:bg-red-50"
                          onClick={() => {
                            setDeleteError(null);
                            setDeleteTarget(item);
                          }}
                          aria-label={`ลบ ${item.code}`}
                        >
                          <Trash2 className="size-3.5" aria-hidden />
                          ลบ
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <p className="border-t border-slate-100 px-4 py-2.5 text-xs text-slate-400">
          อุปกรณ์ที่ถูกใช้ในโครงการจะลบไม่ได้ — ให้ปิดใช้งานแทนเพื่อเก็บประวัติการเลือกใช้
        </p>
      </section>

      <EquipmentFormModal
        open={formOpen}
        category={editing?.category ?? tab}
        item={editing}
        onClose={() => setFormOpen(false)}
        onSaved={handleSaved}
      />

      <Modal
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title="ยืนยันการลบอุปกรณ์"
        description={
          deleteTarget
            ? `${deleteTarget.brand} ${deleteTarget.model} (${deleteTarget.code})`
            : undefined
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteTarget(null)} disabled={deleting}>
              ยกเลิก
            </Button>
            <Button variant="danger" onClick={() => void handleDelete()} disabled={deleting}>
              {deleting ? "กำลังลบ..." : "ลบอุปกรณ์"}
            </Button>
          </>
        }
      >
        {deleteError ? (
          <div className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>{deleteError}</span>
          </div>
        ) : (
          <p className="text-sm text-slate-600">
            การลบไม่สามารถย้อนกลับได้ และจะทำให้โครงการที่อ้างถึงอุปกรณ์นี้ไม่มีอุปกรณ์เลือกไว้
            หากต้องการเก็บประวัติให้ปิดใช้งานแทน
          </p>
        )}
      </Modal>
    </div>
  );
}
