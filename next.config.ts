import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  /**
   * better-sqlite3 เป็น native module จึงต้องโหลดจาก node_modules ตอน runtime
   * ไม่ควรให้ bundler พยายามรวมไฟล์ .node เข้าไปใน build output
   */
  serverExternalPackages: ["better-sqlite3", "@prisma/adapter-better-sqlite3"],
};

export default nextConfig;
