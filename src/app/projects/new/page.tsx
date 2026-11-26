import type { Metadata } from "next";

import { PageHeader } from "@/components/ui/page-header";
import { ProjectForm } from "@/features/projects/components/project-form";
import { lastTwelvePeriods } from "@/features/projects/periods";

export const metadata: Metadata = { title: "สร้างโครงการใหม่" };

/** ต้องคำนวณเดือนย้อนหลังสด ๆ ทุกครั้งที่เปิดหน้า (ไม่ให้ prerender ค้างเดือนเก่า) */
export const dynamic = "force-dynamic";

export default function NewProjectPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-5 py-8">
      <PageHeader
        title="สร้างโครงการใหม่"
        description="กรอกข้อมูลลูกค้าและบิลค่าไฟ 12 เดือน — ส่วนที่ขาดสามารถดูได้จากกราฟและคำเตือนด้านล่าง"
      />
      <ProjectForm mode="create" defaultPeriods={lastTwelvePeriods()} />
    </div>
  );
}
