# Solar Proposal App

เว็บแอปพลิเคชันสำหรับฝ่ายขายโซลาร์เซลล์ (ใช้ภายในบริษัท **AES**) — ตั้งแต่ตั้งค่าสูตรคำนวณ
จัดการอุปกรณ์ รับบิลค่าไฟ 12 เดือน คำนวณความคุ้มค่า เลือกอุปกรณ์ ไปจนถึงออก **ใบเสนอราคา A4 พร้อมตาราง BOQ**
ที่พิมพ์หรือบันทึกเป็น PDF ได้จากเบราว์เซอร์

> **สถานะ:** ใช้งานได้ครบทั้ง 5 ส่วน — Dashboard · Settings · Equipment · Projects & Bills · Calculation · Quotation
> ข้อมูลตัวอย่างทั้งหมดเป็นข้อมูลสมมติเพื่อการสาธิต (ยี่ห้อ/ราคา/ตัวเลขค่าไฟไม่ใช่ข้อมูลจริง)

**Stack หลัก:** Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · Prisma 7 + SQLite · Recharts · Zod · Vitest

---

## สารบัญ

1. [ภาพรวมระบบ](#1-ภาพรวมระบบ)
2. [ฟีเจอร์ทั้งหมด](#2-ฟีเจอร์ทั้งหมด)
3. [ทำไมเลือก Tech Stack นี้](#3-ทำไมเลือก-tech-stack-นี้)
4. [โครงสร้างโฟลเดอร์สำคัญ](#4-โครงสร้างโฟลเดอร์สำคัญ)
5. [ติดตั้งและรันโปรเจกต์](#5-ติดตั้งและรันโปรเจกต์)
6. [ข้อมูลตั้งต้น / ข้อมูลตัวอย่าง](#6-ข้อมูลตั้งต้น--ข้อมูลตัวอย่าง)
7. [สูตรคำนวณทั้งหมด](#7-สูตรคำนวณทั้งหมด)
8. [REST API](#8-rest-api)
9. [สคริปต์ที่ใช้บ่อย](#9-สคริปต์ที่ใช้บ่อย)
10. [การทดสอบ](#10-การทดสอบ)
11. [ข้อจำกัดและแนวทางต่อยอด](#11-ข้อจำกัดและแนวทางต่อยอด)
12. [เอกสารเพิ่มเติม](#12-เอกสารเพิ่มเติม)

---

## 1. ภาพรวมระบบ

ระบบออกแบบตามลำดับการทำงานจริงของฝ่ายขาย 5 ขั้น:

```
   ┌─────────────┐   ┌──────────────┐   ┌─────────────────┐   ┌──────────────┐   ┌────────────────┐
   │  1. Setting │──▶│ 2. Equipment │──▶│ 3. Project +    │──▶│ 4. Calculation│──▶│ 5. Quotation   │
   │ ค่าคงที่สูตร │   │ แผง/อินเวอร์  │   │    Bills 12 เดือน│   │ + เลือกอุปกรณ์│   │  A4 + BOQ + PDF│
   └─────────────┘   └──────────────┘   └─────────────────┘   └──────────────┘   └────────────────┘
```

- **ไม่ hardcode ตัวเลขทางธุรกิจ** — ค่าไฟ, Ft, Demand charge, margin, ส่วนลด PPA, ขนาดขั้นต่ำ
  ทั้งหมดอ่านจากตาราง `Setting` ที่แก้ได้จากหน้าเว็บ
- **สูตรคำนวณเป็น pure function** (`src/lib/solarCalculator.ts`) — ใช้ตัวเดียวกันทั้งฝั่ง server (บันทึกผล)
  และฝั่ง client (พรีวิวสดเมื่อเปลี่ยนอุปกรณ์) จึงได้ตัวเลขตรงกันเสมอ และเขียน unit test ได้โดยไม่ต้องมี DB
- **Snapshot ผลลัพธ์** — ผลคำนวณถูกเก็บลง `Project` ทั้งคอลัมน์สรุปและ JSON เพื่อให้ย้อนดูได้ว่าใช้ค่า Setting ใด
- **Single-tenant, ไม่มีระบบ login** — ออกแบบเป็นเครื่องมือภายในทีมขาย

---

## 2. ฟีเจอร์ทั้งหมด

| หน้า | Route | ความสามารถ |
| --- | --- | --- |
| Dashboard | `/` | สรุปสถานะฐานข้อมูล (จำนวน Setting/แผง/อินเวอร์เตอร์/โครงการ/บิล) + ทางเข้าแต่ละโมดูล |
| ตั้งค่าสูตร | `/settings` | ฟอร์มแก้ **22 ค่าที่สูตรใช้** แบ่ง 4 กลุ่ม (ขนาดระบบ/กำลังผลิต · ค่าไฟ TOU · EPC · PPA) · แสดงค่าเริ่มต้นของทุกช่อง · เตือนเมื่อยังไม่บันทึก · ปุ่ม **คืนค่าเริ่มต้น** · validation ข้ามช่อง (เช่น Off-Peak ต้องต่ำกว่า Peak, DC/AC min < max) |
| อุปกรณ์ | `/equipment` | แท็บ **แผงโซลาร์ / อินเวอร์เตอร์** · เพิ่ม/แก้ไขผ่าน modal · ค้นหา · ตั้งตัวเลือกเริ่มต้นได้ 1 ตัวต่อชนิด · ปิดใช้งานแทนการลบ · ลบไม่ได้ถ้าถูกใช้ในโครงการ · กันราคา/กำลังไฟติดลบ |
| โครงการ | `/projects` | ตารางโครงการ + ค้นหา + สถานะ + ขนาดระบบ/ประหยัดต่อปี/คืนทุน + ลบพร้อมยืนยัน |
| สร้างโครงการ | `/projects/new` | ฟอร์มลูกค้า/โครงการ · ตารางบิล **12 เดือน** (เพิ่ม/ลบเดือน) · **อัปโหลด bills.csv** (parse ฝั่ง client) · กราฟแท่ง Peak/Off-Peak **อัปเดตทันที** · เตือนถ้าบิลไม่ครบ 12 เดือน/ค่าติดลบ/เดือนซ้ำ · บันทึกแล้วพาไปหน้าผลคำนวณ |
| ผลการคำนวณ | `/projects/[id]` | การ์ดสรุป (ขนาดระบบ · kWp จริง · จำนวนแผง · ผลิตได้ปีแรก · ประหยัดต่อปี) · **Equipment Selector** (เปลี่ยนแผง/อินเวอร์เตอร์/จำนวนตัว แล้วคำนวณใหม่ทันที) · **DC/AC bar** สีเขียว/เหลือง/แดง · เปรียบเทียบ **EPC vs PPA** · **PPA ฝั่งบริษัท (IRR/NPV 7%/คืนทุน)** · **กราฟค่าไฟก่อน–หลังติดตั้ง** · คำนวณใหม่/แก้ไข/ลบ · กราฟ + ตารางบิล |
| แก้ไขโครงการ | `/projects/[id]/edit` | ฟอร์มเดียวกับหน้าใหม่ (แก้ข้อมูล + แทนที่บิลทั้งชุด) แล้วคำนวณใหม่ |
| ใบเสนอราคา | `/projects/[id]/quotation` | เอกสาร **A4** มืออาชีพ · หัวเอกสารบริษัท/ลูกค้า/โครงการ/วันที่/ขนาด kWp · **ตาราง BOQ** (แผง/อินเวอร์เตอร์/ค่าติดตั้ง) · ยอดก่อน VAT + VAT 7% + ยอดสุทธิ · ตารางสรุป EPC vs PPA · เงื่อนไข + ช่องลงนาม · ปุ่ม **พิมพ์/บันทึกเป็น PDF** (`window.print()`) |

ฟีเจอร์ที่ทำงานเบื้องหลัง: เลขที่โครงการอัตโนมัติ (`SP-2569-0001`), เลือกอุปกรณ์ตั้งต้นอัตโนมัติเมื่อสร้างโครงการ,
คำนวณผลทันทีหลังบันทึก, เก็บ snapshot + warnings ของการคำนวณ, ป้องกันการลบข้อมูลที่ถูกอ้างอิง

---

## 3. ทำไมเลือก Tech Stack นี้

| ชั้น | เทคโนโลยี | เวอร์ชัน | เหตุผล |
| --- | --- | --- | --- |
| Framework | **Next.js (App Router)** | 16.4 | ต้องการหน้า SSR ที่อ่าน DB ตรง ๆ (ไม่ต้องมี API layer สำหรับทุกหน้าจอ) + ยังมี Route Handlers ให้เรียกใช้ซ้ำ/ทดสอบด้วย curl ได้ · รองรับ `print:` และ RSC ทำให้หน้าใบเสนอราคา render จากข้อมูลจริงได้ทันที |
| ภาษา | **TypeScript (strict)** | 5.9 | สูตรคำนวณมีตัวเลขหลายสิบตัวและมีโอกาสสลับหน่วย (kW/kWp/kWh) — type ช่วยกันพลาด และ Prisma generate type ให้ตรง schema |
| Styling | **Tailwind CSS** | 4.3 | เขียน UI เร็วโดยไม่ต้องมี CSS แยกไฟล์ · มี variant `print:hidden` ใช้ซ่อน navbar/ปุ่มตอนพิมพ์ · v4 ไม่ต้องมี `tailwind.config` |
| ORM | **Prisma ORM** | 7.10 | schema อ่านง่าย + migration ที่ตรวจสอบย้อนหลังได้ · `Decimal` สำหรับเงิน · ใช้ `prisma-client` generator (Prisma 7) ที่ generate เป็น TS ในโปรเจกต์ |
| Database | **SQLite** (`better-sqlite3` adapter) | — | เครื่องมือภายในทีมขาย ข้อมูลหลักหมื่นแถว — ไฟล์เดียว backup ง่าย ไม่ต้องตั้ง server · native driver เร็วกว่า และใช้ transaction ได้ · ย้ายไป PostgreSQL ได้โดยแก้ config ไม่กี่บรรทัด |
| กราฟ | **Recharts** | 3.11 | ต้องการ stacked bar (Peak/Off-Peak) + tooltip ภาษาไทยแบบเร็ว — component-based และเข้ากับ React 19 |
| Validation | **Zod** | 4.6 | schema เดียวใช้ทั้งฟอร์ม (client) และ API (server) → ข้อความ error ตรงกัน, ตรวจค่าติดลบ/ขอบเขตได้ที่เดียว |
| CSV | **Papa Parse** | 5.7 | รับมือไฟล์จาก Excel (BOM, คั่นหลักพัน, ชื่อคอลัมน์เพี้ยน) ได้ดีกว่า parser ที่เขียนเอง |
| Test | **Vitest** | 5.1 | รัน ESM/TS ได้ตรง ๆ ไม่ต้อง transpile แยก · test สูตร pure function ได้เร็ว (ไม่ต้องมี DB) |

---

## 4. โครงสร้างโฟลเดอร์สำคัญ

```
solar/
├─ prisma/
│  ├─ schema.prisma            # Setting · Equipment · Project · MonthlyBill (+ enums)
│  ├─ migrations/              # ประวัติ migration (SQLite)
│  ├─ seed.ts                  # seed idempotent: Setting 46 ค่า + equipment.json + demo project
│  └─ seed-data/
│     ├─ equipment.json        # catalog แผง 3 รุ่น / อินเวอร์เตอร์ 4 รุ่น (ข้อมูลสมมติ)
│     └─ bills.example.csv     # บิล 12 เดือนตัวอย่าง
│
├─ src/
│  ├─ app/                     # routing เท่านั้น (business logic อยู่ใน features)
│  │  ├─ api/                  # REST API: equipment · projects · settings
│  │  ├─ equipment/            # หน้าจัดการอุปกรณ์
│  │  ├─ projects/             # รายการ · สร้าง · [id] (ผลคำนวณ) · edit · quotation
│  │  └─ settings/             # หน้าตั้งค่าสูตร
│  │
│  ├─ components/
│  │  ├─ layout/app-shell.tsx  # sidebar/navbar (ซ่อนตอนพิมพ์)
│  │  └─ ui/                   # button · input · modal · badge · page-header
│  │
│  ├─ features/                # logic แยกตามโดเมน (schema/service/components)
│  │  ├─ bills/csv.ts          # parseBillCsv() — ใช้ทั้ง client และ seed
│  │  ├─ calculation/service.ts# โหลด Setting/Project → คำนวณ → บันทึก snapshot
│  │  ├─ equipment/            # CRUD + validation + UI
│  │  ├─ projects/             # CRUD โครงการ/บิล + UI (ฟอร์ม/กราฟ/ตัวเลือกอุปกรณ์)
│  │  ├─ quotation/            # ประกอบ BOQ + เอกสาร A4
│  │  └─ settings/             # ค่า default + schema + service + ฟอร์ม
│  │
│  ├─ lib/
│  │  ├─ solarCalculator.ts    # ⭐ สูตรคำนวณทั้งหมด (pure functions)
│  │  ├─ solarCalculator.test.ts
│  │  ├─ prisma.ts             # Prisma Client singleton + better-sqlite3 adapter
│  │  ├─ api.ts                # helper ของ route handler
│  │  └─ client-api.ts         # fetch wrapper ฝั่ง client
│  │
│  └─ generated/prisma/        # สร้างจาก prisma generate (ไม่ commit)
│
├─ scripts/smoke-api.ts        # smoke test ของ REST API (`npm run test:api`)
├─ docs/                       # architecture · data-model · calculation-spec · code-walkthrough
├─ prisma.config.ts            # Prisma 7 config (datasource + seed command)
└─ vitest.config.ts
```

---

## 5. ติดตั้งและรันโปรเจกต์

### สิ่งที่ต้องมี

- **Node.js ≥ 20.19** (แนะนำ 24 LTS) และ npm
- Windows / macOS / Linux
- ถ้าเครื่องไม่สามารถใช้ prebuilt ของ `better-sqlite3` ได้ ให้ติดตั้ง build tools
  (Windows: Visual Studio Build Tools, Linux: `python3 make g++`)

### ขั้นตอน (Windows PowerShell)

```powershell
# 1) เข้าโฟลเดอร์โปรเจกต์
cd solar

# 2) ติดตั้ง dependencies (postinstall จะรัน `prisma generate` ให้อัตโนมัติ)
npm install

# 3) สร้างไฟล์ environment
Copy-Item .env.example .env

# 4) สร้างฐานข้อมูล + ตารางทั้งหมด (สร้าง prisma/dev.db)
npm run db:migrate

# 5) ใส่ข้อมูลตั้งต้น (Setting 46 ค่า + Equipment 7 รายการ) — รันซ้ำได้ ไม่สร้างข้อมูลซ้ำ
npm run db:seed

# 6) (ทางเลือก) เพิ่มโครงการตัวอย่าง + บิล 12 เดือน
$env:SEED_DEMO = "1"; npm run db:seed

# 7) เปิดเว็บ
npm run dev
```

เปิด **http://localhost:3000**

> macOS / Linux ใช้ `cp .env.example .env` และ `SEED_DEMO=1 npm run db:seed` แทน

### รันแบบ production

```powershell
npm run build
npm run start        # ต้อง build ก่อน
```

### เริ่มฐานข้อมูลใหม่ทั้งหมด

```powershell
npm run db:reset     # migrate reset + seed (ลบข้อมูลเดิมทั้งหมด)
```

### ตรวจ TypeScript และรัน test

```powershell
npm run typecheck    # tsc --noEmit (รวม seed/scripts)
npm test             # unit test ของสูตรคำนวณ (30 เคส)
npm run test:api     # smoke test ของ REST API (41 เคส) — เขียนลง DB dev
```

### ตัวแปร environment (`.env`)

| ตัวแปร | ค่าเริ่มต้น | ความหมาย |
| --- | --- | --- |
| `DATABASE_URL` | `file:./prisma/dev.db` | พาธไฟล์ SQLite (relative กับ root หรือ absolute) |
| `SEED_DEMO` | `0` | `1` = สร้างโครงการตัวอย่างพร้อมบิล 12 เดือนเมื่อ seed |
| `SEED_FORCE` | `0` | `1` = เขียนทับ Setting/Equipment ด้วยค่าในไฟล์ seed |

---

## 6. ข้อมูลตั้งต้น / ข้อมูลตัวอย่าง

| ข้อมูล | รายละเอียด |
| --- | --- |
| **Setting** | 46 ค่า (22 ค่าใช้ในสูตรคำนวณ) — ข้อมูลบริษัทเริ่มต้นเป็น **บริษัท เออีเอส เอ็นเนอร์จี จำกัด (AES)** |
| **Equipment** | แผง `P-550` (SunPeak 550 Wp), `P-580`, `P-630` (BrightCell 630 Wp — ค่าเริ่มต้น) และอินเวอร์เตอร์ `I-20` / `I-30` / `I-40` / `I-50` (20–50 kW) |
| **โครงการตัวอย่าง** | `SP-2026-0001` — โรงงานตัวอย่าง จ.ระยอง, บิล 12 เดือน ปี 2026 รวม **112,350 kWh/ปี**, demand 52–67 kW, ผูกแผง P-630 + อินเวอร์เตอร์ I-40 |

> ข้อมูลทั้งหมดเป็น **ข้อมูลสมมติ** เพื่อการทดสอบ — ยี่ห้อ ราคา และตัวเลขค่าไฟไม่ใช่ข้อมูลจริง
>
> รหัสโครงการตัวอย่างถูกกำหนดตายตัวใน seed (`SP-2026-0001`) เพื่อให้ seed รันซ้ำได้โดยไม่สร้างซ้ำ
> ส่วนโครงการใหม่ที่สร้างจากหน้าเว็บจะได้รหัสตามปี พ.ศ. ปัจจุบัน เช่น `SP-2569-0001`

---

## 7. สูตรคำนวณทั้งหมด

ทุกสูตรอยู่ใน `src/lib/solarCalculator.ts` ในรูป pure function และ **อ่านค่าคงที่จาก Setting ทั้งหมด**

### 7.1 อินพุต

```
monthlyAverageKwh = Σ(totalKwh ของบิล) ÷ จำนวนเดือน
monthlyBillDemandKw[] = demandKw ของแต่ละเดือน
panelWatt = แผงที่เลือก (wp)          inverterAcKw = อินเวอร์เตอร์ที่เลือก (kwAc)
inverterCount = จำนวนอินเวอร์เตอร์    settings = 22 ค่าจากตาราง Setting
```

### 7.2 ขนาดระบบที่แนะนำ (kW)

```
วันทำงานต่อเดือน     = workingDaysPerYear ÷ 12
ไฟใช้ช่วงทำงาน/วัน   = (monthlyAverageKwh × workingUsageRatio) ÷ วันทำงานต่อเดือน
ขนาดดิบ (kW)         = (ไฟใช้ช่วงทำงาน/วัน ÷ (workingHoursPerDay × workingHourUtilization)) × solarCoverageRatio
systemKw             = max( ceil(ขนาดดิบ), minSystemKw )
```

> ค่า default `workingHourUtilization` และ `solarCoverageRatio` = 0.8 ทั้งคู่ จึงตัดกันเหลือ
> `ไฟใช้ต่อวัน ÷ 9` — แต่แยกเป็นคนละพารามิเตอร์เพราะเป็นนโยบายคนละเรื่อง

### 7.3 จำนวนแผง · kWp จริง · DC/AC

```
panelCount = ceil(systemKw × 1000 ÷ panelWatt)
actualKwp  = panelCount × panelWatt ÷ 1000
totalAC_kW = inverterAcKw × inverterCount
dcAcRatio  = actualKwp ÷ totalAC_kW
```

| เงื่อนไข | สถานะ | ข้อความ |
| --- | --- | --- |
| `dcAcRatio < dcAcRatioMin` (0.9) | เหลือง | อินเวอร์เตอร์ใหญ่เกินไป |
| `0.9 ≤ dcAcRatio ≤ 1.3` | เขียว | ปกติ |
| `dcAcRatio > dcAcRatioMax` (1.3) | แดง | อินเวอร์เตอร์จะตัดกำลัง |

### 7.4 พลังงานที่ผลิตได้ปีแรก

```
year1ProductionKwh = actualKwp × peakSunHours × productionDaysPerYear
year1PeakKwh       = year1ProductionKwh × peakUsageSharePct ÷ 100
year1OffPeakKwh    = year1ProductionKwh − year1PeakKwh
```

### 7.5 เงินที่ประหยัดได้ต่อปี

```
peakRate    = peakEnergyRateBahtPerKwh + ftRateBahtPerKwh
offPeakRate = offPeakEnergyRateBahtPerKwh + ftRateBahtPerKwh

energySavingBaht = year1PeakKwh × peakRate + year1OffPeakKwh × offPeakRate

offsetKw(เดือน m) = min(demandOffsetRatio × actualKwp, demandKw ของเดือน m)
demandSavingBaht  = Σ offsetKw(m) × demandChargeBahtPerKw   (รวมทุกเดือน)

totalSavingBaht = energySavingBaht + demandSavingBaht
```

### 7.6 EPC (ลูกค้าซื้อขาด)

```
costBaht         = epcCostPerWp × actualKwp × 1000
sellingPriceBaht = costBaht × (1 + epcMarginPct ÷ 100)
paybackYears     = round( sellingPriceBaht ÷ totalSavingBaht , 1 )
```

### 7.7 PPA (สัญญา 15 ปี · ส่วนลด 20%)

```
สำหรับปี n = 1..ppaTermYears:
  productionKwh(n) = year1ProductionKwh × (1 − annualDegradationPct/100)^(n−1)
  energySaving(n)  = energySavingBaht    × (1 − annualDegradationPct/100)^(n−1)
  demandSaving(n)  = demandSavingBaht    × (1 − demandSavingDegradationPct/100)^(n−1)
  customerSaving(n)= (energySaving(n) + demandSaving(n)) × ppaDiscountPct ÷ 100

customerSavingYear1 = customerSaving(1)
customerSavingTotal = Σ customerSaving(n)
```

> ค่า Demand ใช้ `demandSavingDegradationPct` (default `0` = คงที่ทุกปี) เพราะความสามารถลด demand
> ขึ้นกับกำลังติดตั้ง ไม่ได้ลดตามผลผลิต kWh — ต้องการให้ลดลงด้วยก็ตั้งเป็น 0.4 ได้

### 7.8 คาร์บอนที่ลดได้

```
co2ReductionTonsPerYear = year1ProductionKwh × co2FactorKgPerKwh ÷ 1000
```

### 7.9 BOQ และใบเสนอราคา

```
linePanel     = panelCount × ราคาแผงต่อหน่วย
lineInverter  = inverterCount × ราคาอินเวอร์เตอร์ต่อหน่วย
lineInstall   = sellingPriceBaht(EPC) − linePanel − lineInverter   ← ปรับให้ยอดตรงกับราคาขาย

subtotalBaht   = linePanel + lineInverter + lineInstall
vatBaht        = subtotalBaht × vatPct ÷ 100
grandTotalBaht = subtotalBaht + vatBaht
```

> ถ้าต้นทุนอุปกรณ์สูงกว่าราคาขาย (กรณี margin ต่ำผิดปกติ) `lineInstall` จะถูกปรับเป็น 0
> และระบบจะขึ้นคำเตือน — ไม่ปล่อยให้มีรายการติดลบในเอกสาร

### 7.10 การปัดเศษ

| ค่า | ตำแหน่ง | เหตุผล |
| --- | --- | --- |
| เงิน (บาท) | 2 | หน่วยสตางค์ + กัน float artifact เช่น `623699.9999999999` |
| อัตราค่าไฟ | 4 | ตามหลักที่การไฟฟ้าใช้ |
| `paybackYears` | 1 | ตามสเปก |
| kWh / kW / ratio | ไม่ปัด | ให้ชั้นแสดงผลปัดเอง ลดการสะสม error |

### 7.11 ตัวอย่างตัวเลข (โครงการ demo `SP-2026-0001`)

| รายการ | ค่า |
| --- | --- |
| บิล 12 เดือน | 112,350 kWh/ปี (เฉลี่ย 9,362.5 kWh/เดือน), demand 52–67 kW |
| ไฟใช้ช่วงทำงาน | 365.89 kWh/วัน |
| ขนาดระบบที่แนะนำ | 40.65 → **41 kW** |
| จำนวนแผง (P-630 630 Wp) | **66 แผง** → **41.58 kWp** |
| DC/AC (I-40 × 1) | 41.58 ÷ 40 = **1.0395 → ปกติ** |
| ผลิตได้ปีแรก | **48,835.71 kWh** (Peak 35,161.71 / Off-Peak 13,674.00) |
| มูลค่าไฟที่ประหยัด | 190,642.11 บาท |
| ค่า Demand ที่ลดได้ | 49,745.04 บาท (min(0.75×41.58, demand)×132.93 × 12) |
| **ประหยัดต่อปี** | **240,387.15 บาท** |
| EPC | ต้นทุน 623,700 → ราคาขาย **717,255** → คืนทุน **3.0 ปี** |
| PPA 15 ปี | ปีแรก 48,077.43 → รวมสัญญา **705,421.80 บาท** |
| CO₂ | 24.41 ตัน/ปี |
| BOQ | แผง 231,000 + อินเวอร์เตอร์ 70,000 + ติดตั้ง 416,255 = 717,255 · VAT 7% 50,207.85 · **สุทธิ 767,462.85** |

### 7.12 สูตรของส่วนเสริม (ไม่บังคับ)

**PPA ฝั่งบริษัท** — `src/features/calculation/ppa-finance.ts`

```
capex            = ต้นทุน EPC ต่อวัตต์ × kWp × 1000
รายได้ปี n        = (energySaving × (1−deg)^(n−1) + demandSaving) × (1 − ส่วนลด PPA)
ค่าใช้จ่ายปี n    = O&M (0.4 บาท/W/ปี) + ประกัน (0.3% ของ capex)
                  + ค่าเปลี่ยนอินเวอร์เตอร์ (3 บาท/W) เฉพาะปีที่ 12
net cash flow(n) = รายได้ − ค่าใช้จ่าย
NPV              = Σ netCF(n) ÷ (1+7%)^n  −  capex
IRR              = อัตราคิดลดที่ทำให้ NPV = 0 (หาด้วยวิธี bisection)
ระยะคืนทุน        = ปีแรกที่กระแสเงินสดสะสม ≥ 0 (ทศนิยม 1 ตำแหน่ง)
```

> ค่า 7%, 0.4 บาท/W/ปี, 0.3%, ปีที่ 12, 3 บาท/W เป็น **ค่า default ในโมดูล** (ยังไม่ผูกกับหน้า Setting)
> ส่วน `ppaDiscountPct`, `ppaTermYears`, `annualDegradationPct` และต้นทุนต่อ Wp อ่านจาก Setting จริง

**กราฟค่าไฟก่อน–หลังติดตั้ง** — `src/features/projects/components/before-after-bill-chart.tsx`

```
ค่าไฟก่อนติด (เดือน m) = peak × (Peak+Ft) + offpeak × (OffPeak+Ft) + demand × 132.93
ค่าไฟหลังติด (เดือน m) = ค่าไฟก่อนติด − (ส่วนแบ่งเงินประหยัดพลังงาน) − (Demand ที่ลดได้เดือนนั้น)
```

> กราฟนี้เป็น **ประมาณการ** และปัจจุบันคำนวณด้วยอัตราค่าไฟคงที่ในโค้ด (ไม่ขึ้นกับ Setting)
> — ระบุไว้ในหัวข้อข้อจำกัด (ข้อ 1 ใน `docs/code-walkthrough.md`)

---

## 8. REST API

รูปแบบ response เหมือนกันทุก endpoint: สำเร็จ `{ data }` · ผิดพลาด `{ error: { code, message, fieldErrors? } }`

| Method | Path | คำอธิบาย |
| --- | --- | --- |
| `GET` | `/api/equipment?category=&q=&includeInactive=` | รายการอุปกรณ์ + ตัวกรอง/ค้นหา |
| `POST` | `/api/equipment` | สร้างอุปกรณ์ (422 ค่าไม่ผ่าน / 409 รหัสซ้ำ) |
| `PUT` | `/api/equipment/[id]` | แก้ไขอุปกรณ์ |
| `DELETE` | `/api/equipment/[id]` | ลบ (409 ถ้าถูกใช้ในโครงการ) |
| `GET` | `/api/settings` | 22 ค่าที่สูตรใช้ |
| `PUT` | `/api/settings` | บันทึก 22 ค่า |
| `POST` | `/api/settings/reset` | คืนค่าเริ่มต้น (เฉพาะ 22 ค่า) |
| `GET` | `/api/projects?q=&status=` | รายการโครงการ |
| `POST` | `/api/projects` | สร้างโครงการ + บิลทั้งชุด + คำนวณอัตโนมัติ |
| `GET` | `/api/projects/[id]` | รายละเอียด + บิล + ผลคำนวณ |
| `PUT` | `/api/projects/[id]` | แก้ไข + แทนที่บิลทั้งชุด |
| `DELETE` | `/api/projects/[id]` | ลบโครงการ (บิลลบตาม Cascade) |
| `PUT` | `/api/projects/[id]/equipment` | บันทึกอุปกรณ์ที่เลือก (แผง/อินเวอร์เตอร์/จำนวน) |
| `POST` | `/api/projects/[id]/recalculate` | คำนวณใหม่ด้วย Setting/อุปกรณ์ล่าสุด |

---

## 9. สคริปต์ที่ใช้บ่อย

| คำสั่ง | ทำอะไร |
| --- | --- |
| `npm run dev` | dev server (http://localhost:3000) |
| `npm run build` / `npm start` | build / รัน production |
| `npm run typecheck` | ตรวจ TypeScript ทั้งโปรเจกต์ |
| `npm test` | unit test สูตรคำนวณ (Vitest) |
| `npm run test:watch` | unit test แบบ watch |
| `npm run test:api` | smoke test REST API (เขียนลง DB dev) |
| `npm run db:migrate` | สร้าง/apply migration จาก schema |
| `npm run db:push` | sync schema โดยไม่สร้าง migration (ใช้ตอน prototype) |
| `npm run db:seed` | seed ข้อมูลตั้งต้น (idempotent) |
| `npm run db:reset` | ลบ + สร้างฐานข้อมูลใหม่ แล้ว seed |
| `npm run db:studio` | เปิด Prisma Studio ดูข้อมูล |
| `npm run db:generate` | generate Prisma Client ใหม่หลังแก้ schema |

---

## 10. การทดสอบ

| ชุดทดสอบ | จำนวน | ครอบคลุม |
| --- | --- | --- |
| `npm test` (Vitest) | **30 เคส** | sizing (รวมติดขั้นต่ำ 30 kW), จำนวนแผง/DC-AC (รวมขอบเขต 0.9/1.3), พลังงานปีแรก, เงินประหยัด (รวมเพดาน demand), EPC, PPA (demand คงที่ vs ลดลง), PPA ฝั่งบริษัท (IRR/NPV/เปลี่ยนอินเวอร์เตอร์ปี 12), helper และการตรวจค่าอินพุต |
| `npm run test:api` (smoke) | **41 เคส** | equipment CRUD + validation, projects CRUD + บิล + คำนวณอัตโนมัติ, อัปเดตอุปกรณ์, BOQ = ราคาขาย EPC, VAT/ยอดสุทธิ, settings GET/PUT/reset |
| `npm run typecheck` | — | TypeScript strict ทั้งโปรเจกต์ (รวม seed/scripts) |

> ⚠️ `test:api` เขียนข้อมูลลงฐานข้อมูล dev จริง — สร้าง/ลบโครงการและอุปกรณ์ทดสอบ
> และคืนค่า Setting กลับเป็น default ตอนจบ (แนะนำให้รันบน DB ที่ไม่ใช่ข้อมูลจริง)

---

## 11. ข้อจำกัดและแนวทางต่อยอด

**ข้อจำกัดปัจจุบัน**

- ไม่มีระบบ login/สิทธิ์ผู้ใช้ และยังเป็น single-tenant (บริษัทเดียว)
- ใบเสนอราคายังไม่ถูก freeze ลง DB — เลขที่เอกสารคำนวณแบบ deterministic จากรหัสโครงการ
  (`QT-2569-0001`) ยังไม่บันทึก `quotationNo` / `boqSnapshot` และยังไม่เปลี่ยนสถานะเป็น `QUOTED`
- ยังไม่มี browser E2E test (ทดสอบด้วย unit test + smoke test ของ API + build)
- SQLite เหมาะกับทีมเล็ก — ถ้ามีผู้ใช้พร้อมกันมากควรย้ายไป PostgreSQL
- รองรับสกุลเงินบาท (THB) และ VAT 7% ตามค่าใน Setting เท่านั้น

**ต่อยอดได้**

- ปุ่ม "ออกเอกสาร" → บันทึกเลขที่ + snapshot + เปลี่ยนสถานะ `QUOTED`
- หน้าตั้งค่าข้อมูลบริษัท/เงื่อนไขใบเสนอราคา (ปัจจุบันแก้ผ่าน DB/seed)
- เทมเพลตใบเสนอราคาหลายแบบ + โลโก้บริษัท
- Audit log การแก้ราคา/Setting (เพราะมีผลกับเอกสารที่ออกแล้ว)
- ย้ายไป PostgreSQL + ระบบ login + row-level ownership

---

## 12. เอกสารเพิ่มเติม

| ไฟล์ | เนื้อหา |
| --- | --- |
| [`docs/architecture.md`](docs/architecture.md) | ชั้นของระบบ · โครงสร้างโฟลเดอร์ทั้งหมด · เหตุผลการตัดสินใจ (design decisions) · REST API |
| [`docs/data-model.md`](docs/data-model.md) | ER diagram · รายละเอียดทุก model/field · ประวัติ migration · รูปแบบไฟล์ CSV |
| [`docs/calculation-spec.md`](docs/calculation-spec.md) | สูตรคำนวณแบบละเอียด + snapshot JSON + ตัวอย่างตัวเลขชุดเดียวกับ unit test |
| [`docs/code-walkthrough.md`](docs/code-walkthrough.md) | อธิบายโค้ดทีละไฟล์ · เส้นทางข้อมูล 4 flow · เช็กลิสต์เทียบโจทย์ · สิ่งที่ยังไม่เสร็จ · สคริปต์คลิป 3–5 นาที |
