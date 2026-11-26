# สถาปัตยกรรมและโครงสร้างโปรเจกต์

เอกสารนี้อธิบายการแบ่งชั้น (layers), โครงสร้างโฟลเดอร์ทั้งหมด และเหตุผลเบื้องหลังการตัดสินใจสำคัญ
ของ Solar Proposal App

---

## 1. ภาพรวมการแบ่งชั้น

```
┌──────────────────────────────────────────────────────────────┐
│  src/app/            Routing + Page/Route Handlers (RSC)      │  ← บางที่สุด
│  app/<route>/page.tsx  →  เรียก service ของ feature            │
└───────────────────────────┬──────────────────────────────────┘
                            │
┌───────────────────────────▼──────────────────────────────────┐
│  src/features/<domain>/                                       │
│    schemas.ts   Zod: ตรวจข้อมูลนำเข้า (ใช้ร่วม client/server)  │
│    service.ts   Business logic + Prisma query (server only)   │
│    actions.ts   Server Actions ("use server") สำหรับ mutation │
│    components/  UI เฉพาะโดเมน                                 │
└───────────────────────────┬──────────────────────────────────┘
                            │
┌───────────────────────────▼──────────────────────────────────┐
│  src/lib/            Prisma client, utils, formatters          │
│  prisma/             schema, migrations, seed                  │
└──────────────────────────────────────────────────────────────┘
```

**หลักการ**

1. `src/app` ทำหน้าที่แค่ประกอบหน้าและเรียกใช้ service — ไม่มี business logic ในไฟล์ page
2. business logic ทุกตัวอยู่ใน `src/features/<domain>` เพื่อให้เรียกใช้ซ้ำได้จาก Server Action,
   Route Handler และ seed script
3. Zod schema อยู่ที่ชั้น feature จึงใช้ตรวจได้ทั้งฝั่ง client (ฟอร์ม) และ server (action)
4. ข้อมูลที่ `src/features` คืนกลับถูกออกแบบให้ serialize ได้ (Decimal → number ที่ขอบ)

---

## 2. โครงสร้างโฟลเดอร์ทั้งหมด

เครื่องหมาย: ✅ มีในขั้นที่ 1 · ⏳ จะเพิ่มในขั้นถัดไป

```
solar/
├─ prisma/
│  ├─ schema.prisma                  ✅ Setting, Equipment, Project, MonthlyBill
│  ├─ seed.ts                        ✅ seed idempotent (Setting + Equipment + demo project)
│  ├─ seed-data/
│  │  ├─ equipment.json              ✅ catalog แผง/อินเวอร์เตอร์ (ข้อมูลสมมติ)
│  │  └─ bills.example.csv           ✅ ตัวอย่างบิล 12 เดือน (ใช้ทดสอบ CSV import)
│  ├─ migrations/
│  │  ├─ migration_lock.toml         ✅
│  │  ├─ 20261126085416_init/        ✅ ตารางทั้งหมด
│  │  ├─ 20261126085823_add_inverter_count/  ✅ เพิ่ม Project.inverterCount
│  │  ├─ 20261126091000_calc_settings_fields/ ✅ rename 3 + เพิ่ม 13 คอลัมน์ใน Setting
│  │  └─ 20261126094216_bill_amount_optional/ ✅ MonthlyBill.amountBaht เป็น nullable
│  └─ dev.db                         (SQLite — ไม่ commit, อยู่ใน .gitignore)
│
├─ src/
│  ├─ app/                           # App Router: routing เท่านั้น
│  │  ├─ layout.tsx                  ✅ root layout + AppShell
│  │  ├─ globals.css                 ✅ Tailwind v4 + @media print (A4)
│  │  ├─ page.tsx                    ✅ dashboard + สถานะฐานข้อมูล
│  │  ├─ settings/
│  │  │  └─ page.tsx                 ✅ หน้าตั้งค่าสูตรคำนวณ (ฟอร์ม 22 ค่า)
│  │  ├─ equipment/
│  │  │  └─ page.tsx                 ✅ หน้าจัดการอุปกรณ์ (CRUD + แท็บ)
│  │  ├─ projects/
│  │  │  ├─ page.tsx                 ✅ รายการโครงการ (ค้นหา/ลบ)
│  │  │  ├─ new/
│  │  │  │  └─ page.tsx              ✅ สร้างโครงการ + บิล 12 เดือน + กราฟ + CSV import
│  │  │  └─ [projectId]/
│  │  │     ├─ layout.tsx            ✅ tab: ภาพรวม/ผลคำนวณ · ใบเสนอราคา
│  │  │     ├─ page.tsx              ✅ หน้าผลการคำนวณของโครงการ (KPI + กราฟ + ตารางบิล)
│  │  │     ├─ edit/page.tsx         ✅ แก้ไขโครงการ/บิล (ใช้ฟอร์มเดียวกับหน้า new)
│  │  │     └─ quotation/page.tsx    ✅ ใบเสนอราคา A4 + BOQ + สรุป EPC/PPA + พิมพ์/PDF
│  │  └─ api/                        ✅ REST API (ดูหัวข้อ 2.1)
│  │     ├─ equipment/route.ts              GET (list/filter) + POST (create)
│  │     ├─ equipment/[id]/route.ts         PUT + DELETE
│  │     ├─ projects/route.ts               GET (list/search) + POST (create + บิล + คำนวณ)
│  │     ├─ projects/[id]/route.ts          GET + PUT (แทนที่บิลทั้งชุด) + DELETE
│  │     ├─ projects/[id]/equipment/route.ts PUT (เลือกแผง/อินเวอร์เตอร์ + จำนวน + คำนวณใหม่)
│  │     ├─ projects/[id]/recalculate/route.ts  POST (คำนวณใหม่)
│  │     ├─ settings/route.ts               GET + PUT (22 ค่าของสูตร)
│  │     └─ settings/reset/route.ts         POST (คืนค่าเริ่มต้น)
│  │     └─ (ยังไม่มี) quotation/pdf ⏳
│  │
│  ├─ components/
│  │  ├─ layout/
│  │  │  └─ app-shell.tsx            ✅ sidebar + navigation
│  │  ├─ ui/
│  │  │  ├─ page-header.tsx          ✅ หัวข้อหน้า
│  │  │  ├─ module-placeholder.tsx   ✅ การ์ดบอกขอบเขตงาน (หน้า skeleton)
│  │  │  ├─ button.tsx               ✅ ปุ่ม (primary/secondary/ghost/danger)
│  │  │  ├─ input.tsx                ✅ Label / Input / Select / FormField
│  │  │  ├─ modal.tsx                ✅ Modal (Escape/backdrop/scroll lock)
│  │  │  └─ badge.tsx                ✅ Badge
│  │  ├─ charts/
│  │  │  ├─ bill-peak-offpeak-chart.tsx      ⏳ Recharts stacked bar + line (amount)
│  │  │  └─ cashflow-comparison-chart.tsx    ⏳ EPC vs PPA
│  │  └─ forms/                      ⏳ ฟอร์มที่ใช้ร่วมหลายหน้า
│  │
│  ├─ features/                      # แยกตามโดเมนธุรกิจ
│  │  ├─ settings/
│  │  │  ├─ defaults.ts              ✅ DEFAULT_SETTINGS (46 ค่า) + SETTINGS_ID
│  │  │  ├─ schemas.ts               ✅ solarSettingsUpdateSchema (22) + settingsUpdateSchema (46)
│  │  │  ├─ types.ts                 ✅ CALCULATOR_SETTING_KEYS + SolarSettingsDto
│  │  │  ├─ service.ts               ✅ getSolarSettings / update / reset
│  │  │  ├─ actions.ts               ⏳ Server Action (ยังไม่ต้องใช้ — ใช้ REST API)
│  │  │  └─ components/settings-form.tsx     ✅ ฟอร์มจัดกลุ่ม + ปุ่มบันทึก/คืนค่าเริ่มต้น
│  │  ├─ equipment/
│  │  │  ├─ schemas.ts               ✅ equipmentInputSchema (discriminated union) + schema ของ seed
│  │  │  ├─ types.ts                 ✅ EquipmentListItem / payload + label ภาษาไทย
│  │  │  ├─ service.ts               ✅ list/create/update/delete + กฎ default 1 ตัว/หมวด
│  │  │  ├─ actions.ts               ⏳ Server Action (ยังไม่ต้องใช้ — ใช้ REST API)
│  │  │  └─ components/
│  │  │     ├─ equipment-manager.tsx ✅ แท็บ + ค้นหา + ตาราง + confirm ลบ
│  │  │     └─ equipment-form-modal.tsx ✅ ฟอร์มเพิ่ม/แก้ไข (validate ด้วย schema เดียวกับ API)
│  │  ├─ projects/
│  │  │  ├─ schemas.ts               ✅ projectInputSchema + projectBillSchema
│  │  │  ├─ types.ts                 ✅ ProjectListItem/Detail + status label/tone
│  │  │  ├─ periods.ts               ✅ lastTwelvePeriods() (เดือนเริ่มต้นของฟอร์ม)
│  │  │  ├─ service.ts               ✅ เลขที่โครงการ, CRUD, แทนที่บิล, เลือกอุปกรณ์อัตโนมัติ
│  │  │  └─ components/
│  │  │     ├─ projects-list.tsx     ✅ ตารางรายการ + ค้นหา + ลบ
│  │  │     ├─ project-form.tsx      ✅ ฟอร์ม + ตารางบิล + CSV + กราฟ real-time
│  │  │     ├─ project-actions.tsx   ✅ คำนวณใหม่ / แก้ไข / ลบ
│  │  │     ├─ project-calculation.tsx ✅ การ์ดสรุป + equipment selector + DC/AC bar + EPC/PPA
│  │  │     ├─ bill-usage-chart.tsx  ✅ Recharts stacked bar (Peak/Off-Peak)
│  │  │     └─ bill-chart-panel.tsx  ✅ ห่อกราฟด้วย dynamic import (ssr:false)
│  │  ├─ bills/
│  │  │  ├─ csv.ts                   ✅ parseBillCsv() (คอลัมน์เสริม optional) + summarizeBills()
│  │  │  ├─ service.ts               ⏳ replaceBillsForProject() (transaction)
│  │  │  └─ actions.ts               ⏳ importCsvAction()
│  │  ├─ calculation/                # ขั้นที่ 4 (แกนคำนวณ)
│  │  │  └─ service.ts               ✅ โหลด Setting+Project → เรียกสูตร → บันทึก snapshot ลง Project
│  │  └─ quotation/                  # ขั้นที่ 5 (เอกสาร)
│  │     ├─ types.ts                 ✅ QuotationData / QuotationLine
│  │     ├─ service.ts               ✅ ประกอบ BOQ (แผง/อินเวอร์เตอร์/ส่วนต่างค่าติดตั้ง) + VAT
│  │     └─ components/print-button.tsx ✅ ปุ่ม window.print()
│  │     └─ (อนาคต) numbering.ts + freeze snapshot ลง Project ⏳
│  │
│  ├─ lib/
│  │  ├─ api.ts                      ✅ helper ของ route handler (jsonOk/jsonFail/toApiError)
│  │  ├─ client-api.ts               ✅ apiRequest + ClientApiError (ฝั่ง client)
│  │  ├─ zod.ts                       ✅ แปลง ZodError → field errors
│  │  ├─ prisma.ts                   ✅ Prisma Client singleton + better-sqlite3 adapter
│  │  ├─ solarCalculator.ts          ✅ pure functions: sizing, DC/AC, saving, EPC, PPA
│  │  ├─ solarCalculator.test.ts     ✅ unit test 29 เคส (Vitest)
│  │  └─ utils.ts                    ✅ cn(), formatBaht(), formatBillingPeriod(), decimalToNumber()
│  │
│  ├─ types/                         ⏳ type ที่ใช้ร่วมหลาย feature (เช่น BOQ line)
│  └─ generated/
│     └─ prisma/                     # สร้างจาก `prisma generate` (ไม่ commit)
│
├─ docs/
│  ├─ architecture.md                ✅
│  ├─ data-model.md                  ✅
│  └─ calculation-spec.md            ✅
│
├─ .env / .env.example               ✅ DATABASE_URL, SEED_DEMO
├─ next.config.ts                    ✅ serverExternalPackages สำหรับ better-sqlite3
├─ vitest.config.ts                  ✅ unit test ของสูตรคำนวณ (alias @/ → src)
├─ scripts/smoke-api.ts              ✅ smoke test ของ REST API (`npm run test:api`)
├─ postcss.config.mjs                ✅ Tailwind v4
├─ prisma.config.ts                  ✅ Prisma 7 config (schema, migrations, seed, datasource)
├─ tsconfig.json                     ✅ strict + path alias `@/*` → `src/*`
└─ package.json                      ✅
```

### 2.1 REST API

| Method | Path | ทำอะไร | Validation |
| --- | --- | --- | --- |
| `GET` | `/api/equipment` | รายการอุปกรณ์ (`?category=`, `?q=`, `?includeInactive=`) | query params |
| `POST` | `/api/equipment` | สร้างอุปกรณ์ | `equipmentInputSchema` |
| `PUT` | `/api/equipment/[id]` | แก้ไขอุปกรณ์ (ส่งข้อมูลครบชุด) | `equipmentInputSchema` |
| `DELETE` | `/api/equipment/[id]` | ลบอุปกรณ์ (409 ถ้าถูกใช้ในโครงการ) | — |
| `GET` | `/api/settings` | 22 ค่าที่สูตรคำนวณใช้ | — |
| `PUT` | `/api/settings` | อัปเดต 22 ค่า (ไม่แตะข้อมูลบริษัท) | `solarSettingsUpdateSchema` |
| `POST` | `/api/settings/reset` | คืนค่าเริ่มต้นของ 22 ค่า | — |
| `GET` | `/api/projects` | รายการโครงการ (`?q=`, `?status=`) | query params |
| `POST` | `/api/projects` | สร้างโครงการ + บิลทั้งชุด + คำนวณอัตโนมัติ | `projectInputSchema` |
| `GET` | `/api/projects/[id]` | รายละเอียด + บิล + ผลคำนวณ | — |
| `PUT` | `/api/projects/[id]` | แก้ไขข้อมูล + แทนที่บิลทั้งชุด + คำนวณใหม่ | `projectInputSchema` |
| `DELETE` | `/api/projects/[id]` | ลบโครงการ (บิลลบตาม Cascade) | — |
| `PUT` | `/api/projects/[id]/equipment` | บันทึกอุปกรณ์ที่เลือก (แผง/อินเวอร์เตอร์/จำนวน) + คำนวณใหม่ | `projectEquipmentSchema` |
| `POST` | `/api/projects/[id]/recalculate` | คำนวณใหม่ (422 ถ้าข้อมูลไม่พร้อม) | — |

รูปแบบ response เหมือนกันทุก endpoint: สำเร็จ `{ data }` · ผิดพลาด `{ error: { code, message, fieldErrors? } }`
โดยมี helper กลางที่ `src/lib/api.ts` (`jsonOk`, `jsonFail`, `toApiError`, `readJsonBody`) และฝั่ง client ใช้
`src/lib/client-api.ts` (`apiRequest`) ซึ่ง unwrap `{ data }` และโยน `ClientApiError` พร้อม `fieldMessages`
ให้ฟอร์มแสดงข้อความใต้ input ได้ทันที

---

## 3. เส้นทางการไหลของข้อมูล (data flow)

```
                    ┌──────────────┐
                    │   Setting    │  (singleton: id = "default")
                    └──────┬───────┘
                           │ ค่าคงที่ทุกตัวของสูตร
┌──────────┐   ┌───────────▼────────────┐   ┌──────────────┐
│ Equipment│──▶│        Project         │◀──│ MonthlyBill  │
│ PANEL /  │   │ ข้อมูลลูกค้า + อุปกรณ์   │   │ 12 เดือน      │
│ INVERTER │   │ + ผลคำนวณ (snapshot)    │   │ (unique/month)│
└──────────┘   │ + ใบเสนอราคา (snapshot) │   └──────────────┘
               └────────────────────────┘
```

1. **ขั้นที่ 2**: แก้ `Setting` → มีผลกับการคำนวณครั้งถัดไป (ไม่ย้อนไปแก้เอกสารที่ออกแล้ว)
2. **ขั้นที่ 3**: สร้าง `Project` → เลือกอุปกรณ์เริ่มต้นจาก `Equipment.isDefault` → เพิ่ม `MonthlyBill`
   (กรอกมือหรือ import CSV ผ่าน `parseBillCsv`)
3. **ขั้นที่ 4**: คำนวณ → เขียนผลลง `Project` ทั้งแบบคอลัมน์ที่ต้อง query (`systemKwp`, `paybackYears`)
   และ `calculationSnapshot` (JSON) สำหรับรายละเอียดทั้งหมด
4. **ขั้นที่ 5**: ออกใบเสนอราคา → freeze `quotationNo`, `boqSnapshot`, ยอดเงินลง `Project`
   เอกสารที่ออกแล้วจะไม่เปลี่ยนแม้แก้ Setting/ราคาอุปกรณ์ภายหลัง

---

## 4. การตัดสินใจสำคัญ (design decisions)

| # | เรื่อง | ทางที่เลือก | เหตุผล / ทางเลือกที่พิจารณาแล้ว |
| --- | --- | --- | --- |
| 1 | รูปแบบตาราง Setting | **singleton row + คอลัมน์ที่มีชนิดชัดเจน** (46 ค่า) | type-safe, query ครั้งเดียวจบ, สร้างฟอร์ม/validate ได้ตรง ๆ — ทางเลือก key-value (`key`,`valueJson`) ยืดหยุ่นกว่าแต่ต้อง cast ชนิดทุกครั้งที่ใช้ในสูตร และพิมพ์ผิดได้ตอน runtime |
| 2 | ชนิดข้อมูลเงิน | **`Decimal`** (`priceBaht`, `amountBaht`, ยอดใบเสนอราคา) | กัน float drift ตอนรวมยอด BOQ/VAT — จุดแลกเปลี่ยน: `Decimal` serialize เป็น JSON ไม่ได้ตรง ๆ จึงมี `decimalToNumber()` ไว้แปลงที่ขอบการแสดงผล |
| 3 | ตารางอุปกรณ์ | **ตารางเดียว + `category` + ฟิลด์เฉพาะชนิดแบบ nullable** | ตรงกับโจทย์ (Model: Equipment) และทำให้หน้า "เลือกอุปกรณ์" query เดียวได้ — ข้อเสียคือ DB บังคับ required ตามชนิดไม่ได้ จึงใช้ Zod discriminated union แทน |
| 4 | ผลคำนวณ | **เก็บทั้งคอลัมน์สรุป + JSON snapshot** | คอลัมน์สรุปใช้ sort/filter ในรายการโครงการ, JSON เก็บรายละเอียด (กระแสเงินสดรายปี, ตารางเทียบ EPC/PPA) โดยไม่ต้อง migrate schema ทุกครั้งที่เพิ่มตัวเลข |
| 5 | ใบเสนอราคา | **freeze ลง Project (`quotationNo`, `boqSnapshot`, ยอดเงิน)** | เอกสารที่ส่งลูกค้าแล้วต้องไม่เปลี่ยนตาม master data — ขั้นถัดไปถ้าต้องรองรับหลายฉบับจะแยกตาราง `Quotation` (1:N) โดยคง snapshot ไว้เช่นเดิม |
| 6 | การลบ | `MonthlyBill` → `onDelete: Cascade`, อุปกรณ์ที่ถูกอ้างถึง → `SetNull` + `isActive` | บิลเป็นข้อมูลลูกของโครงการ ลบโครงการควรลบตาม; อุปกรณ์เป็น master data ต้องไม่พาโครงการหายไป |
| 7 | จำนวนเงิน/หน่วยไฟ | `Float` สำหรับ kWh/kW, `Decimal` สำหรับเงิน | kWh เป็นค่าประมาณทางวิศวกรรม ไม่ต้องใช้ decimal; เงินต้องแม่น |
| 8 | เดือนของบิล | `period String` = `"YYYY-MM"` + `@@unique([projectId, period])` | เรียงตามตัวอักษร = เรียงตามเวลา, อ่านง่ายใน CSV, และ unique กัน import ซ้ำที่ระดับ DB |
| 9 | Validation | **Zod 4 ที่ชั้น feature** | ใช้ร่วม client/server ได้, error ภาษาไทย, ทดสอบได้โดยไม่ต้องมี DB |
| 10 | Prisma 7 | **`prisma-client` generator + driver adapter (`better-sqlite3`)** | ตามแนวทาง Prisma 7 (ไม่ generate ลง node_modules, ต้องส่ง adapter เอง) — `better-sqlite3` เป็น native module จึงต้องอยู่ใน `serverExternalPackages` ของ Next |
| 11 | Seed | **idempotent + env flag `SEED_FORCE` / `SEED_DEMO`** | รันซ้ำได้โดยไม่ทับค่าที่ผู้ใช้แก้; ใช้ find-then-create และตรวจ `equipment.json` ด้วย Zod ก่อนเขียน |
| 12 | UI | **Server Components เป็นหลัก, Server Actions สำหรับ mutation** | ลด API layer ที่ไม่จำเป็น; route handler ใช้เฉพาะกรณีต้องรับไฟล์/สตรีม (CSV, PDF) |
| 13 | สูตรคำนวณ | **pure functions ใน `src/lib/solarCalculator.ts` + service แยกชั้น** | สูตรไม่แตะ Prisma/เวลา/สุ่ม → test ได้ด้วย Vitest โดยไม่ต้องมี DB; service เป็นที่เดียวที่โหลด Setting/Project แล้วบันทึก snapshot (แยก "คำนวณ" ออกจาก "เก็บผล") |
| 14 | ชั้น API | **Route Handlers + Zod schema ชุดเดียวกับฟอร์ม** | ฟอร์มและ API ตรวจด้วย schema เดียวกัน (single source of truth) → ข้อความ error ตรงกัน; เลือก REST แทน Server Actions เพราะต้องเรียกซ้ำจากที่อื่นได้ (เช่น สคริปต์ import) และ debug ด้วย curl ได้ |

---

## 5. แนวทางต่อยอด

- **Auth / หลายผู้ใช้**: เพิ่ม `User`, `ownerId` ใน `Project` และ row-level filter ที่ service layer
- **ย้ายไป PostgreSQL**: เปลี่ยน `provider` + `DATABASE_URL` และ adapter (`@prisma/adapter-pg`);
  schema แทบไม่ต้องแก้ เพราะไม่ได้พึ่งฟีเจอร์เฉพาะ SQLite (ยกเว้นข้อจำกัด enum/boolean ที่ Prisma จัดการให้)
- **Audit log**: เพิ่มตาราง `AuditLog` บันทึกการแก้ Setting/ราคา เพราะมีผลกับใบเสนอราคา
- **เทมเพลตใบเสนอราคาหลายแบบ**: แยก `QuotationTemplate` และเวอร์ชันเอกสาร
- **ทดสอบ**: `formulas.ts` (ขั้นที่ 4) ควรเป็น pure function แล้วเขียน unit test ด้วย Vitest
  โดยใช้ค่าตัวอย่างใน `docs/calculation-spec.md`
