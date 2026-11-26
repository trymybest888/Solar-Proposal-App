"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Calculator, Pencil, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { apiRequest, ClientApiError } from "@/lib/client-api";

/** ปุ่มจัดการในหน้าโครงการ: คำนวณใหม่ / แก้ไข / ลบ */
export function ProjectActions({
  projectId,
  projectName,
}: {
  projectId: string;
  projectName: string;
}) {
  const router = useRouter();

  const [busy, setBusy] = useState<"recalc" | "delete" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const recalculate = async () => {
    setBusy("recalc");
    setError(null);

    try {
      await apiRequest(`/api/projects/${projectId}/recalculate`, { method: "POST" });
      router.refresh();
    } catch (requestError) {
      setError(
        requestError instanceof ClientApiError ? requestError.message : "คำนวณใหม่ไม่สำเร็จ",
      );
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    setBusy("delete");
    setDeleteError(null);

    try {
      await apiRequest(`/api/projects/${projectId}`, { method: "DELETE" });
      router.push("/projects");
      router.refresh();
    } catch (requestError) {
      setDeleteError(
        requestError instanceof ClientApiError ? requestError.message : "ลบโครงการไม่สำเร็จ",
      );
      setBusy(null);
    }
  };

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => router.push(`/projects/${projectId}/edit`)}>
          <Pencil className="size-4" aria-hidden />
          แก้ไข
        </Button>

        <Button variant="secondary" onClick={() => void recalculate()} disabled={busy !== null}>
          <Calculator className="size-4" aria-hidden />
          {busy === "recalc" ? "กำลังคำนวณ..." : "คำนวณใหม่"}
        </Button>

        <Button
          variant="ghost"
          className="text-red-600 hover:bg-red-50"
          onClick={() => {
            setDeleteError(null);
            setConfirmOpen(true);
          }}
          disabled={busy !== null}
        >
          <Trash2 className="size-4" aria-hidden />
          ลบโครงการ
        </Button>
      </div>

      {error ? (
        <p className="mt-2 flex items-start gap-1.5 text-sm text-red-700">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          {error}
        </p>
      ) : null}

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="ยืนยันการลบโครงการ"
        description={projectName}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmOpen(false)} disabled={busy !== null}>
              ยกเลิก
            </Button>
            <Button variant="danger" onClick={() => void remove()} disabled={busy !== null}>
              {busy === "delete" ? "กำลังลบ..." : "ลบโครงการ"}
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
            บิลค่าไฟทั้งหมดของโครงการนี้จะถูกลบไปด้วย และไม่สามารถย้อนกลับได้
          </p>
        )}
      </Modal>
    </>
  );
}
