import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

/**
 * Vitest config
 *
 * - test เฉพาะ unit test ของ pure function (ไม่ต้องต่อฐานข้อมูล)
 * - alias `@/` ให้ตรงกับ tsconfig เพื่อให้ import path เดียวกันทั้งแอปและ test
 */
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    // ใช้ worker_threads แทนการ fork process — รันได้ใน container/CI ที่จำกัดการ spawn
    // และเพียงพอสำหรับ unit test ของ pure function
    pool: "threads",
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
});
