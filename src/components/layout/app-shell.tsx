"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Cpu, FolderKanban, LayoutDashboard, Settings2, Sun } from "lucide-react";

import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/", label: "ภาพรวม", icon: LayoutDashboard },
  { href: "/projects", label: "โครงการ", icon: FolderKanban },
  { href: "/equipment", label: "อุปกรณ์", icon: Cpu },
  { href: "/settings", label: "ตั้งค่าสูตรคำนวณ", icon: Settings2 },
] as const;

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <aside className="print-hidden border-b border-slate-200 bg-white print:hidden md:w-64 md:shrink-0 md:border-r md:border-b-0">
        <div className="flex items-center gap-2 px-5 py-4">
          <span className="flex size-9 items-center justify-center rounded-lg bg-brand-500/15 text-brand-700">
            <Sun className="size-5" aria-hidden />
          </span>
          <div className="leading-tight">
            <p className="text-sm font-semibold text-slate-900">Solar Proposal</p>
            <p className="text-xs text-slate-500">ระบบออกใบเสนอราคาโซลาร์</p>
          </div>
        </div>

        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:overflow-visible">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2 rounded-lg px-3 py-2 text-sm whitespace-nowrap transition-colors",
                  active
                    ? "bg-brand-50 font-medium text-brand-700"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
                )}
              >
                <Icon className="size-4" aria-hidden />
                {label}
              </Link>
            );
          })}
        </nav>

        <div className="hidden px-5 pt-2 pb-5 text-xs text-slate-400 md:block">
          เครื่องมือฝ่ายขาย · ใบเสนอราคาโซลาร์
        </div>
      </aside>

      <main className="min-w-0 flex-1">{children}</main>
    </div>
  );
}
