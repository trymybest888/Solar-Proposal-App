import Link from "next/link";

const TABS = [
  { segment: "", label: "ภาพรวม / ผลคำนวณ" },
  { segment: "quotation", label: "ใบเสนอราคา / BOQ" },
] as const;

export default async function ProjectLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  const base = `/projects/${projectId}`;

  return (
    <div className="mx-auto max-w-6xl px-5 py-8 print:max-w-none print:p-0">
      <nav className="print-hidden mb-6 flex gap-1 overflow-x-auto border-b border-slate-200 print:hidden">
        {TABS.map((tab) => (
          <Link
            key={tab.segment || "overview"}
            href={tab.segment ? `${base}/${tab.segment}` : base}
            className="rounded-t-lg px-3 py-2 text-sm whitespace-nowrap text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          >
            {tab.label}
          </Link>
        ))}
      </nav>
      {children}
    </div>
  );
}
