import Link from "next/link";
import { ArrowUpRight, Database } from "lucide-react";

import { PageHeader } from "@/components/ui/page-header";
import { prisma } from "@/lib/prisma";

/** หน้านี้ต้องอ่านฐานข้อมูลทุกครั้ง (ห้าม prerender ตอน build) */
export const dynamic = "force-dynamic";

type DbStats =
  | { ok: true; settings: number; panels: number; inverters: number; projects: number; bills: number }
  | { ok: false; message: string };

async function loadDbStats(): Promise<DbStats> {
  try {
    const [settings, panels, inverters, projects, bills] = await Promise.all([
      prisma.setting.count(),
      prisma.equipment.count({ where: { category: "PANEL" } }),
      prisma.equipment.count({ where: { category: "INVERTER" } }),
      prisma.project.count(),
      prisma.monthlyBill.count(),
    ]);

    return { ok: true, settings, panels, inverters, projects, bills };
  } catch {
    return { ok: false, message: "ไม่สามารถเชื่อมต่อข้อมูลได้ในขณะนี้" };
  }
}

const MODULES = [
  {
    step: "1",
    title: "ตั้งค่าสูตรคำนวณ",
    href: "/settings",
    description: "ค่าที่ใช้คำนวณขนาดระบบ กำลังผลิต ค่าไฟ ต้นทุน EPC และเงื่อนไข PPA",
    status: "แก้ไขค่าได้เอง พร้อมปุ่มคืนค่าเริ่มต้น",
  },
  {
    step: "2",
    title: "อุปกรณ์",
    href: "/equipment",
    description: "รายการแผงโซลาร์และอินเวอร์เตอร์ที่ฝ่ายขายเลือกใช้",
    status: "เพิ่ม แก้ไข และลบ พร้อมตรวจสอบราคาและสเปก",
  },
  {
    step: "3",
    title: "โครงการและบิลค่าไฟ",
    href: "/projects",
    description: "สร้างโครงการ กรอกหรืออัปโหลดบิลค่าไฟย้อนหลัง 12 เดือน",
    status: "ดูกราฟ Peak/Off-Peak ก่อนบันทึก และระบบคำนวณให้ทันที",
  },
  {
    step: "4",
    title: "ผลการคำนวณ",
    href: "/projects",
    description: "ขนาดระบบที่แนะนำ จำนวนแผง DC/AC และเงินที่ลูกค้าประหยัดได้",
    status: "เลือกอุปกรณ์แล้วเทียบรูปแบบ EPC กับ PPA ได้ในหน้าเดียว",
  },
  {
    step: "5",
    title: "ใบเสนอราคา & BOQ",
    href: "/projects",
    description: "ออกใบเสนอราคาพร้อมตาราง BOQ ให้ลูกค้า",
    status: "เอกสารขนาด A4 พิมพ์หรือบันทึกเป็น PDF ได้ทันที",
  },
] as const;

export default async function DashboardPage() {
  const stats = await loadDbStats();

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-5 py-8">
      <PageHeader
        title="ภาพรวมระบบ"
        description="งานขายโซลาร์ครบวงจร — ตั้งแต่ตั้งค่าสูตรคำนวณ การเลือกอุปกรณ์ ไปจนถึงการออกใบเสนอราคาให้ลูกค้า"
      />

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2">
          <Database className="size-4 text-slate-500" aria-hidden />
          <h2 className="text-sm font-semibold text-slate-900">ข้อมูลในระบบ</h2>
        </div>

        {stats.ok ? (
          <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[
              { label: "ชุดค่าตั้งต้น", value: stats.settings },
              { label: "แผงโซลาร์", value: stats.panels },
              { label: "อินเวอร์เตอร์", value: stats.inverters },
              { label: "โครงการ", value: stats.projects },
              { label: "บิลค่าไฟ", value: stats.bills },
            ].map((item) => (
              <div key={item.label} className="rounded-lg bg-slate-50 px-3 py-2">
                <dt className="text-xs text-slate-500">{item.label}</dt>
                <dd className="text-lg font-semibold text-slate-900">
                  {item.value.toLocaleString("th-TH")}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {stats.message} กรุณาติดต่อผู้ดูแลระบบ
          </p>
        )}

        {stats.ok && stats.settings === 0 ? (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            ยังไม่มีข้อมูลตั้งต้นในระบบ กรุณาติดต่อผู้ดูแลระบบ
          </p>
        ) : null}
      </section>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {MODULES.map((module) => (
          <Link
            key={module.title}
            href={module.href}
            className="group flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition-colors hover:border-brand-300 hover:bg-brand-50/30"
          >
            <div className="flex items-start justify-between gap-3">
              <span className="flex size-7 items-center justify-center rounded-md bg-slate-100 text-xs font-semibold text-slate-600 group-hover:bg-brand-100 group-hover:text-brand-700">
                {module.step}
              </span>
              <ArrowUpRight className="size-4 text-slate-300 group-hover:text-brand-600" aria-hidden />
            </div>
            <h3 className="mt-3 text-base font-semibold text-slate-900">{module.title}</h3>
            <p className="mt-1 flex-1 text-sm text-slate-600">{module.description}</p>
            <p className="mt-3 text-xs text-slate-500">{module.status}</p>
          </Link>
        ))}
      </section>
    </div>
  );
}
