import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/ui/page-header";
import { ProjectForm } from "@/features/projects/components/project-form";
import { lastTwelvePeriods } from "@/features/projects/periods";
import { getProjectFormInitial } from "@/features/projects/service";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>;
}): Promise<Metadata> {
  const { projectId } = await params;
  const initial = await getProjectFormInitial(projectId).catch(() => null);

  return { title: initial ? `แก้ไข ${initial.name}` : "แก้ไขโครงการ" };
}

export default async function EditProjectPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  const initial = await getProjectFormInitial(projectId).catch(() => null);

  if (!initial) notFound();

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-5 py-8">
      <PageHeader
        title={`แก้ไขโครงการ ${initial.name}`}
        description="เมื่อบันทึก ระบบจะแทนที่บิลทั้งชุดและคำนวณผลใหม่ให้อัตโนมัติ"
      />
      <ProjectForm mode="edit" initial={initial} defaultPeriods={lastTwelvePeriods()} />
    </div>
  );
}
