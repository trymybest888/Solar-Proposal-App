"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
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
import { formatBaht, formatNumber, formatThaiDate } from "@/lib/utils";

import {
  PROJECT_STATUS_LABEL,
  PROJECT_STATUS_TONE,
  type ProjectListItem,
} from "../types";

/**
 * รายการโครงการ (เรียกข้อมูลจาก GET /api/projects)
 * - ค้นหาด้วยเลขที่/ชื่อโครงการ/ชื่อลูกค้า
 * - ลบพร้อมยืนยัน (DELETE /api/projects/[id])
 */
export function ProjectsList() {
  const router = useRouter();

  const [items, setItems] = useState<ProjectListItem[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [banner, setBanner] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<ProjectListItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const data = await apiRequest<ProjectListItem[]>("/api/projects");
      setItems(data);
    } catch (error) {
      setItems([]);
      setLoadError(error instanceof ClientApiError ? error.message : "โหลดรายการโครงการไม่สำเร็จ");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const list = items ?? [];
    const term = search.trim().toLowerCase();
    if (!term) return list;

    return list.filter((item) =>
      [item.code, item.name, item.customerName].some((value) => value.toLowerCase().includes(term)),
    );
  }, [items, search]);

  const handleDelete = async () => {
    if (!deleteTarget) return;

    setDeleting(true);
    setDeleteError(null);

    try {
      await apiRequest(`/api/projects/${deleteTarget.id}`, { method: "DELETE" });
      setBanner({ tone: "success", text: `ลบโครงการ ${deleteTarget.code} แล้ว` });
      setDeleteTarget(null);
      await load();
      router.refresh();
    } catch (error) {
      setDeleteError(error instanceof ClientApiError ? error.message : "ลบโครงการไม่สำเร็จ");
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
          <button type="button" onClick={() => setBanner(null)} className="text-xs underline">
            ปิด
          </button>
        </div>
      ) : null}

      <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div className="relative w-full max-w-xs">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-slate-400"
              aria-hidden
            />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="ค้นหาเลขที่ / ชื่อโครงการ / ลูกค้า"
              className="pl-8"
              aria-label="ค้นหาโครงการ"
            />
          </div>

          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => void load()} aria-label="โหลดใหม่">
              <RefreshCw className="size-4" aria-hidden />
            </Button>
            <Button onClick={() => router.push("/projects/new")}>
              <Plus className="size-4" aria-hidden />
              สร้างโครงการ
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
          <table className="w-full min-w-[900px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                <th className="px-4 py-2 font-medium">เลขที่ / โครงการ</th>
                <th className="px-4 py-2 font-medium">ลูกค้า</th>
                <th className="px-4 py-2 text-center font-medium">บิล</th>
                <th className="px-4 py-2 font-medium">สถานะ</th>
                <th className="px-4 py-2 text-right font-medium">ขนาดระบบ</th>
                <th className="px-4 py-2 text-right font-medium">ประหยัด/ปี</th>
                <th className="px-4 py-2 text-right font-medium">คืนทุน</th>
                <th className="px-4 py-2 font-medium">อัปเดต</th>
                <th className="px-4 py-2 text-right font-medium">จัดการ</th>
              </tr>
            </thead>

            <tbody>
              {items === null ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                    กำลังโหลดข้อมูล...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-500">
                    {search ? (
                      `ไม่พบโครงการที่ตรงกับ "${search}"`
                    ) : (
                      <span>
                        ยังไม่มีโครงการ —{" "}
                        <Link href="/projects/new" className="text-brand-700 underline">
                          สร้างโครงการแรก
                        </Link>
                      </span>
                    )}
                  </td>
                </tr>
              ) : (
                filtered.map((project) => (
                  <tr
                    key={project.id}
                    className="border-b border-slate-100 last:border-0 hover:bg-slate-50/60"
                  >
                    <td className="px-4 py-2.5">
                      <Link href={`/projects/${project.id}`} className="font-medium text-slate-900 hover:text-brand-700">
                        {project.name}
                      </Link>
                      <div className="font-mono text-xs text-slate-400">{project.code}</div>
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">{project.customerName}</td>
                    <td className="px-4 py-2.5 text-center text-slate-600">{project.billCount}</td>
                    <td className="px-4 py-2.5">
                      <Badge tone={PROJECT_STATUS_TONE[project.status]}>
                        {PROJECT_STATUS_LABEL[project.status]}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-slate-700">
                      {project.systemKwp === null ? "—" : `${formatNumber(project.systemKwp, 2)} kWp`}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-slate-700">
                      {project.annualSavingBaht === null ? "—" : formatBaht(project.annualSavingBaht)}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-slate-700">
                      {project.paybackYears === null ? "—" : `${formatNumber(project.paybackYears, 1)} ปี`}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-500">
                      {formatThaiDate(project.updatedAt)}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => router.push(`/projects/${project.id}`)}
                        >
                          <ExternalLink className="size-3.5" aria-hidden />
                          เปิด
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => router.push(`/projects/${project.id}/edit`)}
                          aria-label={`แก้ไข ${project.code}`}
                        >
                          <Pencil className="size-3.5" aria-hidden />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-red-600 hover:bg-red-50"
                          onClick={() => {
                            setDeleteError(null);
                            setDeleteTarget(project);
                          }}
                          aria-label={`ลบ ${project.code}`}
                        >
                          <Trash2 className="size-3.5" aria-hidden />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <Modal
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title="ยืนยันการลบโครงการ"
        description={deleteTarget ? `${deleteTarget.name} (${deleteTarget.code})` : undefined}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteTarget(null)} disabled={deleting}>
              ยกเลิก
            </Button>
            <Button variant="danger" onClick={() => void handleDelete()} disabled={deleting}>
              {deleting ? "กำลังลบ..." : "ลบโครงการ"}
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
            การลบจะลบบิลค่าไฟทั้งหมดของโครงการนี้ด้วย (ไม่สามารถย้อนกลับได้)
          </p>
        )}
      </Modal>
    </div>
  );
}
