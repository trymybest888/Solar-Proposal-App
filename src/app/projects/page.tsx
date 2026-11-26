import type { Metadata } from "next";

import { PageHeader } from "@/components/ui/page-header";
import { ProjectsList } from "@/features/projects/components/projects-list";

export const metadata: Metadata = { title: "โครงการ" };

export default function ProjectsPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-5 py-8">
      <PageHeader
        title="โครงการ"
        description="รายการโครงการทั้งหมด — สถานะ ขนาดระบบที่คำนวณได้ และเงินที่ประหยัดต่อปี"
      />
      <ProjectsList />
    </div>
  );
}
