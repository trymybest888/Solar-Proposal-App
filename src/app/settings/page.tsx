import type { Metadata } from "next";

import { PageHeader } from "@/components/ui/page-header";
import { SettingsForm } from "@/features/settings/components/settings-form";

export const metadata: Metadata = { title: "ตั้งค่าสูตรคำนวณ" };

export default function SettingsPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-5 py-8">
      <PageHeader
        title="ตั้งค่าสูตรคำนวณ"
        description="ค่าที่ใช้คำนวณขนาดระบบ กำลังผลิต ค่าไฟ และราคา — ปรับให้ตรงกับเงื่อนไขจริงของแต่ละงานได้เอง"
      />
      <SettingsForm />
    </div>
  );
}
