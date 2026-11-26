# คู่มืออธิบายโค้ดและสถาปัตยกรรม (สำหรับทำคลิป + สัมภาษณ์)

เอกสารนี้ตอบ 3 คำถาม: **โค้ดแบ่งเป็นส่วนไหน / แต่ละส่วนอยู่ไฟล์ไหน / โจทย์ข้อไหนทำแล้วหรือยังไม่เสร็จ**
เขียนให้ใช้เตรียมคลิป 3–5 นาที และเตรียมตอบคำถามวันสัมภาษณ์ได้เลย

> อัปเดตล่าสุด: ตรงกับโค้ดในโฟลเดอร์นี้ (build ผ่าน · unit test 30 · smoke test API 41)

---

## 1. ภาพรวมใน 30 วินาที

เว็บแอปสำหรับฝ่ายขายโซลาร์: ตั้งค่าสูตร → จัดการอุปกรณ์ → สร้างโครงการพร้อมบิล 12 เดือน →
คำนวณและเลือกอุปกรณ์ → ออกใบเสนอราคา A4 พร้อม BOQ (พิมพ์/PDF)

```
┌───────────────────────────── ผู้ใช้ (เบราว์เซอร์) ─────────────────────────────┐
│  หน้าเว็บ (React / Client Components)                                         │
│  ฟอร์ม · ตาราง · กราฟ Recharts · Modal · ปุ่มพิมพ์                           │
└───────────────┬───────────────────────────────────────────────┬───────────────┘
                │ fetch (JSON)                                  │ RSC (server render)
                ▼                                               ▼
┌────────────────────────────── Next.js App Router ─────────────────────────────┐
│  src/app/**/page.tsx        → หน้าเว็บ (Server Component อ่าน DB ตรง ๆ)        │
│  src/app/api/**/route.ts    → REST API (GET/POST/PUT/DELETE)                  │
└───────────────┬───────────────────────────────────────────────┬───────────────┘
                │ เรียก service                                  │ เรียก service
                ▼                                               ▼
┌────────────────────────── src/features/<domain>/ ─────────────────────────────┐
│  schemas.ts (Zod)  ·  service.ts (Prisma + กฎธุรกิจ)  ·  components/ (UI)      │
│  + src/lib/solarCalculator.ts  (สูตรคำนวณ pure function)                      │
└───────────────┬───────────────────────────────────────────────────────────────┘
                ▼
        Prisma Client (src/lib/prisma.ts)  →  SQLite (prisma/dev.db)
```

**หลักคิด 5 ข้อ (พูดในคลิปได้เลย)**

1. `src/app` ทำหน้าที่แค่ routing — business logic อยู่ใน `src/features/*`
2. สูตรคำนวณเป็น **pure function** ไฟล์เดียว (`solarCalculator.ts`) ใช้ทั้ง server และ client
3. **Zod schema ชุดเดียว** ใช้ทั้งฟอร์มและ API → ข้อความ error ตรงกัน
4. ค่าคงที่ทางธุรกิจทั้งหมดอยู่ในตาราง **Setting** (ไม่ hardcode ในสูตร)
5. ผลคำนวณถูก **snapshot** ลง Project (ทั้งคอลัมน์สรุปและ JSON)

---

## 2. แผนที่ไฟล์ (เปิดโชว์ในคลิปทีละส่วน)

### 2.1 Routing — `src/app/`

| ไฟล์ | หน้าที่ |
| --- | --- |
| `app/layout.tsx` | Root layout + `AppShell` (sidebar) + ภาษาไทย |
| `app/page.tsx` | Dashboard: นับจำนวน Setting/แผง/อินเวอร์เตอร์/โครงการ/บิล |
| `app/globals.css` | Tailwind v4 + **CSS สำหรับพิมพ์ A4** (`@page`, `.a4-sheet`, `.avoid-break`) |
| `app/settings/page.tsx` | หน้าตั้งค่าสูตร (ห่อ `SettingsForm`) |
| `app/equipment/page.tsx` | หน้าจัดการอุปกรณ์ (ห่อ `EquipmentManager`) |
| `app/projects/page.tsx` | รายการโครงการ |
| `app/projects/new/page.tsx` | สร้างโครงการ (คำนวณ 12 เดือนล่าสุดฝั่ง server แล้วส่งให้ฟอร์ม) |
| `app/projects/[projectId]/page.tsx` | **หน้าผลการคำนวณ** — โหลดโครงการ+บิล+อุปกรณ์+Setting แล้วส่งให้ client component |
| `app/projects/[projectId]/layout.tsx` | แท็บของโครงการ (ซ่อนตอนพิมพ์) |
| `app/projects/[projectId]/edit/page.tsx` | แก้ไขโครงการ/บิล |
| `app/projects/[projectId]/quotation/page.tsx` | **ใบเสนอราคา A4 + BOQ** |
| `app/api/equipment/route.ts` | `GET` รายการ/ค้นหา · `POST` สร้าง |
| `app/api/equipment/[id]/route.ts` | `PUT` แก้ไข · `DELETE` ลบ |
| `app/api/settings/route.ts` | `GET` 22 ค่า · `PUT` บันทึก |
| `app/api/settings/reset/route.ts` | `POST` คืนค่าเริ่มต้น |
| `app/api/projects/route.ts` | `GET` รายการ · `POST` สร้าง (+บิล+คำนวณ) |
| `app/api/projects/[id]/route.ts` | `GET` · `PUT` (แทนที่บิลทั้งชุด) · `DELETE` |
| `app/api/projects/[id]/equipment/route.ts` | `PUT` บันทึกอุปกรณ์ที่เลือก |
| `app/api/projects/[id]/recalculate/route.ts` | `POST` คำนวณใหม่ |

### 2.2 Logic แยกตามโดเมน — `src/features/`

| ไฟล์ | หน้าที่ | จุดสำคัญ |
| --- | --- | --- |
| `features/settings/defaults.ts` | ค่า default 46 ค่า + `SETTINGS_ID` | ค่าเดียวที่ hardcode ได้ (เป็น default) |
| `features/settings/schemas.ts` | `solarSettingsUpdateSchema` (22 ค่า) + `settingsUpdateSchema` (46 ค่า) | ขอบเขตทุกค่า + ตรวจข้ามช่อง |
| `features/settings/service.ts` | `getSolarSettings` (:48) · `updateSolarSettings` (:52) · `resetSolarSettings` (:68) | self-heal ถ้ายังไม่มีแถว Setting |
| `features/settings/components/settings-form.tsx` | ฟอร์ม 4 กลุ่ม + ปุ่มบันทึก/คืนค่า | คำนวณสดไม่ต้อง reload |
| `features/equipment/schemas.ts` | `equipmentInputSchema` (discriminated union PANEL/INVERTER) | กันราคา/กำลังติดลบ |
| `features/equipment/service.ts` | `list` (:116) `create` (:147) `update` (:166) `delete` (:192) | default ได้ 1 ตัว/หมวด · ลบไม่ได้ถ้าถูกใช้ |
| `features/equipment/components/equipment-manager.tsx` | แท็บ + ค้นหา + ตาราง + confirm ลบ | |
| `features/equipment/components/equipment-form-modal.tsx` | ฟอร์มเพิ่ม/แก้ (ฟิลด์เปลี่ยนตามชนิด) | validate ด้วย schema เดียวกับ API |
| `features/bills/csv.ts` | `parseBillCsv` (:76) · `summarizeBills` (:237) | คอลัมน์บังคับ 3 ตัว ที่เหลือ optional |
| `features/projects/schemas.ts` | `projectInputSchema` · `projectBillSchema` · `projectEquipmentSchema` | กันค่าติดลบ/เดือนซ้ำ |
| `features/projects/service.ts` | `listProjects` (:225) `getProject` (:249) `createProject` (:318) `updateProject` (:365) `deleteProject` (:413) `recalculateProjectById` (:424) `updateProjectEquipment` (:448) | สร้างเลขที่โครงการ · เลือกอุปกรณ์อัตโนมัติ · แทนที่บิลใน transaction |
| `features/projects/components/project-form.tsx` | ฟอร์ม + ตารางบิล + CSV + กราฟสด | client parse CSV |
| `features/projects/components/project-calculation.tsx` | **หัวใจหน้า `/projects/[id]`**: การ์ดสรุป · equipment selector · DC/AC bar · EPC/PPA · PPA finance · before/after chart | คำนวณสดด้วย pure function |
| `features/projects/components/projects-list.tsx` | ตารางโครงการ + ลบ | |
| `features/projects/components/project-actions.tsx` | ปุ่มคำนวณใหม่/แก้ไข/ลบ | |
| `features/projects/components/bill-usage-chart.tsx` | กราฟ stacked bar Peak/Off-Peak | |
| `features/projects/components/bill-chart-panel.tsx` | ห่อกราฟด้วย `dynamic(ssr:false)` | กัน Recharts พังตอน SSR |
| `features/projects/components/before-after-bill-chart.tsx` | กราฟเทียบค่าไฟก่อน/หลังติดตั้ง | |
| `features/projects/periods.ts` | `lastTwelvePeriods()` | เดือนเริ่มต้น 12 เดือน |
| `features/calculation/service.ts` | `calculateProject` (:171) · `recalculateProject` (:241) | รวมข้อมูล → เรียกสูตร → บันทึก snapshot |
| `features/calculation/ppa-finance.ts` | `calculatePpaCompanyFinance` (:74) | IRR (bisection) · NPV 7% · O&M · ประกัน · เปลี่ยนอินเวอร์เตอร์ปี 12 |
| `features/quotation/service.ts` | `getQuotationData` (:24) | ประกอบ BOQ + VAT + เอกสาร |
| `features/quotation/components/print-button.tsx` | ปุ่ม `window.print()` | |

### 2.3 Shared — `src/lib/` + `src/components/`

| ไฟล์ | หน้าที่ |
| --- | --- |
| `lib/solarCalculator.ts` | **สูตรทั้งหมด** — `calculateSystemSizing` (:381) `calculatePanelConfiguration` (:431) `calculateProduction` (:497) `calculateFirstYearSavings` (:530) `calculateEpc` (:607) `calculatePpa` (:647) `calculateSolarProposal` (:728) + `toSolarSettings` (:301) |
| `lib/prisma.ts` | Prisma Client singleton + `better-sqlite3` adapter (กัน HMR สร้างซ้ำ) |
| `lib/api.ts` | `jsonOk` (:26) `jsonFail` (:30) `readJsonBody` (:44) `toApiError` (:64) — แปลง error เป็น JSON มาตรฐาน |
| `lib/client-api.ts` | `apiRequest` (:28) unwrap `{data}` + โยน `ClientApiError` พร้อม fieldErrors |
| `lib/zod.ts` | แปลง `ZodError` → field errors |
| `lib/utils.ts` | `formatBaht` / `formatNumber` / `formatBillingPeriod` / `formatThaiDate` |
| `components/ui/*` | button · input · modal · badge · page-header |
| `components/layout/app-shell.tsx` | sidebar (ซ่อนตอนพิมพ์) |

### 2.4 ฐานข้อมูล — `prisma/`

| ไฟล์ | หน้าที่ |
| --- | --- |
| `prisma/schema.prisma` | 4 model: `Setting` (46 ค่า) · `Equipment` (PANEL/INVERTER) · `Project` · `MonthlyBill` |
| `prisma/migrations/*` | 4 migration (init → inverterCount → calc settings → amountBaht nullable) |
| `prisma/seed.ts` | seed idempotent: Setting + equipment.json + โครงการตัวอย่าง |
| `prisma/seed-data/equipment.json` | ข้อมูลอุปกรณ์ตามโจทย์ |
| `prisma/seed-data/bills.example.csv` | บิล 12 เดือนตัวอย่าง |

### 2.5 ส่วนเสริม

| ไฟล์ | หน้าที่ |
| --- | --- |
| `scripts/smoke-api.ts` | smoke test 41 เคส เรียก route handler ตรง ๆ (ไม่ต้องเปิด server) |
| `src/lib/solarCalculator.test.ts` | unit test 29 เคสของสูตร |
| `src/features/calculation/ppa-finance.test.ts` | unit test 1 เคส (IRR/NPV/เปลี่ยนอินเวอร์เตอร์) |
| `README.md` · `docs/*.md` | เอกสาร |

---

## 3. เส้นทางข้อมูล 4 flow (ลำดับไฟล์ที่ถูกเรียก — ใช้เล่าในคลิป)

### Flow A: ตั้งค่าสูตร (`/settings`)

```
SettingsForm (client)
  → apiRequest PUT /api/settings
  → app/api/settings/route.ts  → solarSettingsUpdateSchema.parse(body)
  → features/settings/service.ts  updateSolarSettings()
  → prisma.setting.update()
  → คืนค่า 22 ค่า → ฟอร์มแสดง "บันทึกแล้ว"
```

### Flow B: อุปกรณ์ (`/equipment`)

```
EquipmentManager (client)
  → GET /api/equipment?includeInactive=true
  → app/api/equipment/route.ts → features/equipment/service.ts listEquipment()
  → ตาราง

กด "เพิ่ม/แก้ไข" → EquipmentFormModal → equipmentInputSchema.safeParse()
  → POST หรือ PUT /api/equipment[/id]
  → route → service (ตรวจรหัสซ้ำ / default 1 ตัว / ลบไม่ได้ถ้าถูกใช้)
  → prisma.equipment.create/update/delete
```

### Flow C: สร้างโครงการ + บิล (`/projects/new`)

```
app/projects/new/page.tsx (server)  → lastTwelvePeriods()  → ProjectForm (client)

กรอก/อัปโหลด CSV
  → features/bills/csv.ts parseBillCsv()  (ฝั่ง client ทั้งหมด)
  → เติมตาราง + กราฟ Recharts อัปเดตทันที

กดบันทึก
  → projectInputSchema.safeParse()
  → POST /api/projects
  → app/api/projects/route.ts → features/projects/service.ts createProject()
      • generateProjectCode()  → SP-{ปี พ.ศ.}-{running}
      • getDefaultEquipmentForBills() → calculateSystemSizing() แล้วเลือกแผง/อินเวอร์เตอร์ให้
      • prisma.project.create({ bills: { create: [...] } })
      • tryRecalculate() → features/calculation/service.ts recalculateProject()
  → redirect ไป /projects/{id}
```

### Flow D: ผลคำนวณ + เลือกอุปกรณ์ (`/projects/[id]`)

```
app/projects/[projectId]/page.tsx (server)
  • getProject(id)                          → โครงการ + บิล
  • listEquipment({includeInactive:true})   → รายการแผง/อินเวอร์เตอร์
  • getSolarSettings()                      → 22 ค่า
  → <ProjectCalculation ... /> (client)

เปลี่ยน dropdown แผง/อินเวอร์เตอร์/จำนวน
  → calculateSolarProposal() ใน useMemo (ไม่เรียก server)
      • calculateSystemSizing → calculatePanelConfiguration → calculateProduction
      → calculateFirstYearSavings → calculateEpc → calculatePpa
  → การ์ดสรุป / DC-AC bar / EPC-PPA / PPA finance / before-after chart อัปเดตทันที

กด "บันทึกอุปกรณ์"
  → PUT /api/projects/{id}/equipment { panelId, inverterId, inverterCount }
  → projects/service.ts updateProjectEquipment() → recalculateProject()
  → บันทึกคอลัมน์สรุป + calculationSnapshot (JSON)
  → router.refresh()
```

### Flow E: ใบเสนอราคา (`/projects/[id]/quotation`)

```
app/.../quotation/page.tsx (server)
  → features/quotation/service.ts getQuotationData()
      • calculateProject()                  → ได้ผลคำนวณล่าสุด
      • prisma.project + panel + inverter   → ราคาต่อหน่วย
      • BOQ: แผง / อินเวอร์เตอร์ / ค่าติดตั้ง = ราคาขาย EPC − อุปกรณ์
      • VAT 7% (จาก Setting) → ยอดสุทธิ
  → HTML A4 (Tailwind)
  → ปุ่ม PrintButton → window.print() → Save as PDF
```

---

## 4. สูตร ↔ ฟังก์ชัน ↔ ค่า Setting

| โจทย์ | สูตรที่ใช้ | ฟังก์ชัน (ไฟล์:บรรทัด) | ค่า Setting ที่เกี่ยวข้อง |
| --- | --- | --- | --- |
| ก. ขนาดระบบ | `daily = avg×85% ÷ (261/12)`; `kW = ceil(daily ÷ (9×0.8) × 0.8)`; min 30 | `calculateSystemSizing` (`solarCalculator.ts:381`) | `workingDaysPerYear` 261 · `workingUsageRatio` 0.85 · `workingHoursPerDay` 9 · `workingHourUtilization` 0.8 · `solarCoverageRatio` 0.8 · `minSystemKw` 30 |
| ข. จำนวนแผง/kWp | `ceil(kW×1000 ÷ wp)`; `kWp = n×wp/1000` | `calculatePanelConfiguration:431` | ค่ากำลังแผงมาจาก Equipment (`wp`) |
| ข. DC/AC | `kWp ÷ (kWac × จำนวน)` | เดียวกัน | `dcAcRatioMin` 0.9 · `dcAcRatioMax` 1.3 |
| ค. พลังงานปีแรก | `kWp × 4.5 × 261` | `calculateProduction:497` | `peakSunHours` 4.5 · `productionDaysPerYear` 261 · `peakUsageSharePct` 72 |
| ค. มูลค่าไฟ | `peak×(4.1839+Ft) + offpeak×(2.6037+Ft)` | `calculateFirstYearSavings:530` | `peakEnergyRateBahtPerKwh` · `offPeakEnergyRateBahtPerKwh` · `ftRateBahtPerKwh` |
| ค. Demand | `min(75%×kWp, demand เดือนนั้น) × 132.93` รวม 12 เดือน | เดียวกัน | `demandOffsetRatio` 0.75 · `demandChargeBahtPerKw` 132.93 |
| ง. EPC | `cost = 15×kWp×1000`; `price = cost×1.15`; `payback = price ÷ saving` | `calculateEpc:607` | `epcCostPerWp` 15 · `epcMarginPct` 15 |
| จ. PPA | ลูกค้าได้ `20% × saving(n)` รวม 15 ปี, พลังงานลด 0.4%/ปี | `calculatePpa:647` | `ppaDiscountPct` 20 · `ppaTermYears` 15 · `annualDegradationPct` 0.4 · `demandSavingDegradationPct` 0 |
| (เสริม) PPA ฝั่งบริษัท | IRR · NPV 7% · คืนทุน · O&M · ประกัน · เปลี่ยนอินเวอร์เตอร์ปี 12 | `calculatePpaCompanyFinance` (`ppa-finance.ts:74`) | ใช้ `ppaDiscountPct`/`ppaTermYears`/`annualDegradationPct` + ค่า default ในโมดูล (7%, 0.4 บาท/W, 0.3%, ปี 12, 3 บาท/W) |
| CO₂ | `kWh × 0.4999 ÷ 1000` | `calculation/service.ts` (`calculateProject`) | `co2FactorKgPerKwh` |
| BOQ | `ติดตั้ง = ราคาขาย EPC − แผง − อินเวอร์เตอร์`; VAT จาก Setting | `quotation/service.ts:24` | `vatPct` 7 · `withholdingTaxPct` 3 · `quotationValidDays` 30 |

> ทุกฟังก์ชันข้างบนเป็น pure function (ไม่มี I/O) → test ได้โดยไม่ต้องมี DB
> และใช้ตัวเดียวกันทั้ง server (บันทึกผล) และ client (พรีวิวสด) จึงได้เลขตรงกันเสมอ

---

## 5. เช็กลิสต์เทียบโจทย์ (ตามอีเมล)

### 5.1 ขอบเขตบังคับ

| ข้อ | รายละเอียด | สถานะ | หลักฐาน |
| --- | --- | --- | --- |
| 1 | หน้าจัดการแผง/อินเวอร์เตอร์ เพิ่ม/แก้/ลบ | ✅ | `app/equipment/page.tsx` · `features/equipment/*` · API 4 endpoint |
| 2 | สร้างโครงการ กรอก/อัปโหลดบิล 12 เดือน + กราฟ Peak/Off-Peak | ✅ | `app/projects/new/page.tsx` · `project-form.tsx` · `csv.ts` · `bill-usage-chart.tsx` |
| 3 | หน้าผลคำนวณ: ขนาดระบบ จำนวนแผง DC/AC พลังงาน/ปี เงินประหยัด + EPC vs PPA | ✅ | `app/projects/[projectId]/page.tsx` · `project-calculation.tsx` · `solarCalculator.ts` |
| 4 | ใบเสนอราคา + BOQ (แผง/อินเวอร์เตอร์) + พิมพ์/PDF | ✅ | `app/.../quotation/page.tsx` · `quotation/service.ts` · `print-button.tsx` |
| — | Backend บันทึกลงฐานข้อมูลจริง | ✅ | Prisma + SQLite (4 ตาราง, 4 migration) |
| — | README: ติดตั้ง / เหตุผลเทคโนโลยี / วิธีคำนวณ | ✅ | `README.md` (มีครบ 3 ส่วน) |

### 5.2 หลักการคำนวณ (ก–จ)

| ข้อ | สถานะ | หมายเหตุ |
| --- | --- | --- |
| ก. ขนาดระบบ 261 วัน / 85% / 9 ชม. / 0.8 / 0.8 / ขั้นต่ำ 30 kW | ✅ | ครบทุกค่าอยู่ใน Setting และแก้ได้ |
| ข. จำนวนแผง / kWp จริง / DC-AC + เตือน 0.9–1.3 | ✅ | แถบสี + ข้อความเตือนตรงตามโจทย์ |
| ค. พลังงาน 4.5 ชม. × 261 วัน, ลด 0.4%/ปี, 72/28, TOU+Ft, Demand 75%/132.93 | ✅ | ค่า Demand คิดรายเดือนแล้วรวมทั้งปี |
| ง. EPC 15 บาท/W ×1.15, คืนทุน 1 ตำแหน่ง | ✅ | |
| จ. PPA ส่วนลด 20% / 15 ปี / ลดพลังงาน 0.4%/ปี | ✅ | ค่า Demand คงที่ทุกปี (ปรับได้ผ่าน Setting) |

### 5.3 ส่วนเพิ่มเติม (ไม่บังคับ)

| รายการ | สถานะ | หมายเหตุ |
| --- | --- | --- |
| วิเคราะห์ PPA ฝั่งบริษัท: IRR, NPV 7%, คืนทุน, O&M 0.4 บาท/W/ปี, ประกัน 0.3%, เปลี่ยนอินเวอร์เตอร์ปี 12 (3 บาท/W) | ✅ | `ppa-finance.ts` + การ์ดในหน้าโครงการ · ⚠️ ค่า 7%/0.4/0.3%/12/3 เป็น default ในโมดูล ยังไม่ผูกกับ Setting |
| รองรับมือถือ | ⚠️ บางส่วน | ใช้ Tailwind responsive (`sm:`/`md:`/`lg:`) + ตาราง `overflow-x-auto` + nav เลื่อนแนวนอน แต่ยังไม่ได้ทดสอบบนอุปกรณ์จริง |
| กราฟเปรียบเทียบค่าไฟก่อน/หลังติดตั้งรายเดือน | ✅ | `before-after-bill-chart.tsx` · ⚠️ ค่าไฟ "ก่อนติด" คำนวณจากอัตรา TOU คงที่ในโค้ด ไม่ได้อ่าน Setting |
| ตรวจสอบข้อมูลผิด (ติดลบ / บิลไม่ครบ 12 เดือน) | ✅ | Zod ฝั่ง client+server + warning "ไม่ครบ 12 เดือน" |

---

## 6. สิ่งที่ยังไม่เสร็จ / ควรพัฒนาต่อ (พร้อมวิธีแก้)

เรียงตามความสำคัญ — ใช้พูดช่วงท้ายคลิปได้ตรง ๆ

| # | เรื่อง | สถานะ | ผลกระทบ | วิธีแก้ (ประมาณ) |
| --- | --- | --- | --- | --- |
| 1 | **ส่วนเสริม (PPA finance + before/after) ยัง hardcode ค่า TOU/Demand** (`4.1839`, `2.6037`, `0.1623`, `132.93`, `0.75` ใน `project-calculation.tsx` บรรทัด ~172, 198–209) | ⚠️ ทำไม่เสร็จ | ถ้าผู้ใช้แก้ค่าใน Settings การ์ดหลักจะเปลี่ยน แต่การ์ดเสริม/กราฟนี้จะไม่เปลี่ยน → ตัวเลขขัดกัน | ส่งค่า `settings` เข้าไปคำนวณแทนค่าคงที่ (~15 บรรทัด) |
| 2 | **ใบเสนอราคายังไม่ freeze ลง DB** — เลขที่คำนวณสด (`QT-2569-0001`) ไม่ได้บันทึก `quotationNo` / `boqSnapshot` / เปลี่ยนสถานะเป็น `QUOTED` | ⚠️ ยังไม่ทำ | เปิดเอกสารซ้ำได้เลขเดิม (เพราะ derive จากรหัสโครงการ) แต่ไม่มีการล็อกเวอร์ชัน/ยอด ณ วันออกเอกสาร | เพิ่มปุ่ม "ออกเอกสาร" → service อัปเดต Project 3 ฟิลด์ + status |
| 3 | **หน้าตั้งค่าแก้ได้เฉพาะ 22 ค่าของสูตร** — ข้อมูลบริษัท/เงื่อนไขใบเสนอราคาแก้ได้ผ่าน seed/DB เท่านั้น | ⚠️ บางส่วน | เปลี่ยนชื่อบริษัท/ที่อยู่/เลขผู้เสียภาษีในเว็บไม่ได้ | เพิ่ม section ในหน้า settings (schema 46 ค่ามีอยู่แล้ว) |
| 4 | **README/docs ยังไม่ครอบคลุม 2 ฟีเจอร์เสริม** (PPA finance, before/after) | ⚠️ เอกสารตกหล่น | กรรมการอ่าน README แล้วไม่เห็นส่วน bonus | อัปเดต README (กำลังทำในรอบนี้) |
| 5 | **มือถือ** ยังไม่ทดสอบจริง (มี responsive class แต่ตาราง/ฟอร์มกว้าง) | ⚠️ บางส่วน | ประสบการณ์บนจอเล็กอาจไม่ดี | ทดสอบ DevTools 375px + ปรับตารางเป็นการ์ดบนจอเล็ก |
| 6 | **ไม่มี auth / สิทธิ์ผู้ใช้ / หลายบริษัท** | ❌ ยังไม่ทำ | ใครเข้าก็แก้ข้อมูลได้ (เหมาะกับเครื่องมือภายใน) | เพิ่ม NextAuth + `ownerId` |
| 7 | **ไม่มี pagination / ค้นหาฝั่ง server** (ค้นหาใน memory) | ❌ ยังไม่ทำ | ข้อมูลเยอะจะช้า | cursor pagination ใน service + query param |
| 8 | **ไม่มี E2E test / CI** (มี unit + smoke API) | ❌ ยังไม่ทำ | regression ฝั่ง UI จับไม่ได้ | Playwright + GitHub Actions |
| 9 | **บิลที่ไม่กรอก Demand** จะได้ค่า Demand saving = 0 เงียบ ๆ | ⚠️ | ผู้ใช้อาจไม่รู้ว่าลืมกรอก | เพิ่ม warning ใน `calculateSolarProposal` |
| 10 | โครงการตัวอย่างจาก seed เริ่มที่ `DATA_READY` (ยังไม่คำนวณจนกว่าจะกด) | ℹ️ ตั้งใจ | ไม่ผิด แต่สถานะดูเหมือนยังไม่เสร็จ | ให้ seed เรียก recalculate หลังสร้าง (best-effort) |
| 11 | Equipment ไม่มี import/export, ไม่มีรูปสินค้า; ใบเสนอราคาไม่มีโลโก้ | ❌ | เอกสารดูเรียบง่าย | เพิ่มอัปโหลดโลโก้ + export CSV |

> หมายเหตุ: ระหว่างตรวจรอบนี้พบ bug จริงและแก้แล้ว 1 จุด — `customerPhone` ถูกแก้ให้บังคับกรอก
> 10 หลักโดยไม่รับ `-` ทำให้ **สร้างโครงการที่เว้นเบอร์โทรไม่ได้** (และ smoke test แดง)
> แก้เป็น optional + รับรูปแบบมีขีดได้แล้ว (`features/projects/schemas.ts`)

---

## 7. สคริปต์คลิป 3–5 นาที (พร้อมสิ่งที่ต้องกด/พูด)

| เวลา | ภาพที่โชว์ | สิ่งที่พูด |
| --- | --- | --- |
| 0:00–0:20 | หน้า Dashboard | แนะนำตัว + "ระบบออกใบเสนอราคาโซลาร์ 5 ส่วน ตั้งแต่ตั้งค่า → ออกเอกสาร" |
| 0:20–0:45 | เปิด VS Code โฟลเดอร์ `src` | "โครงสร้าง: `app` เป็น routing, `features` เป็น business logic, `lib/solarCalculator.ts` เก็บสูตร pure function" |
| 0:45–1:10 | `/settings` แก้ค่าไฟ Peak | "ค่าทุกตัวอยู่ใน DB ไม่ hardcode — แก้แล้วมีผลกับการคำนวณครั้งถัดไป" |
| 1:10–1:40 | `/equipment` เพิ่มแผงใหม่ (ลองกรอกราคาติดลบ) | "มี validation กันค่าติดลบ, ตั้ง default ได้ 1 ตัว/ชนิด, ลบไม่ได้ถ้าถูกใช้ในโครงการ" |
| 1:40–2:30 | `/projects/new` กดอัปโหลด `bills.csv` | "parse CSV ฝั่ง client, กราฟ Peak/Off-Peak อัปเดตทันที, เตือนถ้าไม่ครบ 12 เดือน → บันทึกแล้วพาไปหน้าผลคำนวณ" |
| 2:30–3:20 | `/projects/[id]` เปลี่ยนแผง → ตัวเลขเปลี่ยน | "คำนวณสดด้วย pure function ตัวเดียวกับ server: เปลี่ยนรุ่นแผงแล้วจำนวนแผง/kWp/DC-AC/เงินประหยัดเปลี่ยนทันที · แถบ DC/AC เขียว=0.9–1.3" |
| 3:20–3:50 | เลื่อนลง EPC vs PPA + PPA ฝั่งบริษัท | "EPC: ต้นทุน/ราคาขาย/คืนทุน · PPA: ลูกค้าประหยัด 20% · ฝั่งบริษัทมี IRR/NPV 7% หลังหัก O&M/ประกัน/เปลี่ยนอินเวอร์เตอร์ปี 12" |
| 3:50–4:25 | `/projects/[id]/quotation` กดพิมพ์ (Ctrl+P) | "เอกสาร A4, BOQ 3 บรรทัด ปรับค่าติดตั้งให้รวมได้เท่ากับราคาขาย EPC พอดี, VAT 7%, ซ่อนเมนูด้วย `print:hidden`" |
| 4:25–4:45 | เปิด `solarCalculator.ts` + ไฟล์ test | "สูตรแยกเป็น pure function → เขียน unit test 29 เคส และมี smoke test API 41 เคส" |
| 4:45–5:00 | หน้า README | "ส่วนที่ยังไม่เสร็จ: freeze ใบเสนอราคา, ผูก PPA finance เข้า Setting, ทดสอบมือถือ" |

**เคล็ดลับ:** กด `Ctrl+Shift+P` → "Toggle Developer Tools" เพื่อโชว์ `print` preview แทนการพิมพ์จริง
หรือใช้ Print → Save as PDF แล้วเปิดไฟล์ให้ดูในคลิป

---

## 8. คำถามที่กรรมการน่าจะถาม (เตรียมคำตอบ)

| คำถาม | คำตอบสั้น + ไฟล์ที่ชี้ |
| --- | --- |
| ทำไมไม่ใช้ Server Actions? | ใช้ REST เพราะทดสอบด้วย curl/สคริปต์ได้ และเรียกซ้ำจากที่อื่นได้ · logic อยู่ service เหมือนกัน (`app/api/*/route.ts` บางมาก) |
| ทำไมเลือก SQLite? | งานภายในทีมขาย ข้อมูลหลักหมื่นแถว ไฟล์เดียว backup ง่าย · ย้าย Postgres แค่เปลี่ยน provider + adapter |
| เงินใช้ Float หรือ Decimal? | `Decimal` ใน Prisma (`priceBaht`, `amountBaht`, `annualSavingBaht`) และปัด 2 ตำแหน่งที่ขอบ |
| กันค่าติดลบอย่างไร? | Zod ที่ client + server (`features/*/schemas.ts`) → 422 + `fieldErrors` แสดงใต้ input |
| ถ้าเพิ่มฟิลด์ Setting ใหม่ทำอย่างไร? | แก้ `schema.prisma` → `migrate dev` → `defaults.ts` + `schemas.ts` + `types.ts` + ฟอร์ม (มีตัวอย่าง migration 4 ไฟล์) |
| test อย่างไร? | `npm test` (30 เคส pure function) · `npm run test:api` (41 เคส ยิง route handler ตรง) · `npm run typecheck` |
| bug ที่เจอและแก้เอง? | (1) `amountBaht` ต้อง nullable เพราะฟอร์มเก็บแค่หน่วยไฟ (2) Prisma 7 `migrate reset` ไม่ seed อัตโนมัติ (3) `customerPhone` เข้มเกินจนเว้นว่างไม่ได้ (4) smoke test พึ่งข้อมูล seed → แก้ให้สร้างข้อมูลทดสอบเอง |
| อะไรจะทำต่อถ้ามีเวลา? | freeze ใบเสนอราคา + auth + mobile + E2E + ผูก PPA finance เข้า Setting |

---

## 9. คำสั่งที่ใช้บ่อยตอนเดโม/แก้โค้ดสด

```powershell
npm run dev                 # เปิดเว็บ (http://localhost:3000)
npm run db:seed             # seed ซ้ำได้ (idempotent)
$env:SEED_DEMO="1"; npm run db:seed   # เพิ่มโครงการตัวอย่าง
npm test                    # unit test 30 เคส
npm run test:api            # smoke test API 41 เคส
npm run typecheck           # ตรวจ TypeScript
npm run build               # production build
```

**ไฟล์ที่ควรเปิดโชว์ในคลิป (เรียงตามลำดับ):**
`src/lib/solarCalculator.ts` → `src/features/calculation/service.ts` →
`src/app/api/projects/route.ts` → `src/features/projects/service.ts` →
`src/features/quotation/service.ts` → `src/lib/solarCalculator.test.ts`
