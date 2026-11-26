import "dotenv/config";
import { defineConfig } from "prisma/config";

/**
 * Prisma 7 ไม่โหลด .env ให้เอง และย้าย connection string มาอยู่ที่ config นี้
 * ใช้ `process.env` ตรง ๆ (ไม่ใช้ `env()` helper) เพื่อให้ `prisma generate`
 * ทำงานได้แม้ยังไม่มี .env (เช่นใน CI ที่ต้องการแค่ type)
 */
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: process.env.DATABASE_URL ?? "file:./prisma/dev.db",
  },
});
