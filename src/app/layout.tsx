import type { Metadata } from "next";

import { AppShell } from "@/components/layout/app-shell";

import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Solar Proposal — ระบบออกใบเสนอราคาโซลาร์",
    template: "%s | Solar Proposal",
  },
  description:
    "เว็บแอปพลิเคชันสำหรับฝ่ายขายโซลาร์: เก็บค่าสูตรคำนวณ จัดการอุปกรณ์ วิเคราะห์บิลค่าไฟ และออกใบเสนอราคาพร้อม BOQ",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th">
      <body className="font-sans antialiased">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
