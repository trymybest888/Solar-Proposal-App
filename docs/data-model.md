# Data Model

ฐานข้อมูล: **SQLite** (`prisma/dev.db`) · ORM: **Prisma 7** (`prisma/schema.prisma`)

---

## 1. ER Diagram

```mermaid
erDiagram
    EQUIPMENT ||--o{ PROJECT : "panelId (category = PANEL)"
    EQUIPMENT ||--o{ PROJECT : "inverterId (category = INVERTER)"
    PROJECT   ||--o{ MONTHLY_BILL : "1 : N (onDelete Cascade)"

    SETTING {
        string id PK "singleton: default"
        float  peakSunHours
        float  performanceRatio
        float  peakEnergyRateBahtPerKwh
        float  ppaRateBahtPerKwh
    }

    EQUIPMENT {
        string id PK
        string code UK
        enum   category "PANEL | INVERTER"
        int    wp "เฉพาะ PANEL"
        float  areaM2 "เฉพาะ PANEL"
        float  kwAc "เฉพาะ INVERTER"
        decimal priceBaht
        bool   isDefault
    }

    PROJECT {
        string id PK
        string code UK
        enum   status
        int    panelCount
        float  systemKwp
        float  dcAcRatio
        json   calculationSnapshot
        string quotationNo UK
        json   boqSnapshot
    }

    MONTHLY_BILL {
        string id PK
        string projectId FK
        string period UK "YYYY-MM"
        float  peakKwh
        float  offpeakKwh
        float  totalKwh
        decimal amountBaht
    }
```

> `Setting` ไม่มีความสัมพันธ์กับตารางอื่น (ยืนเดี่ยว 1 แถว) — เป็นชุดค่าคงที่ที่ถูกอ่านไปใช้ในสูตร

---

## 2. Setting — ค่าคงที่ของสูตรคำนวณ

**Singleton**: ทั้งระบบมีแถวเดียว `id = "default"` (ค่าคงที่ `SETTINGS_ID` ใน `src/features/settings/defaults.ts`)
ข้อจำกัด "ต้องมีแถวเดียว" บังคับที่ชั้น service ไม่ใช่ที่ DB (Prisma/SQLite ไม่มี singleton constraint)

> **ประวัติการเปลี่ยนโครงสร้าง** (migration `20261126091000_calc_settings_fields`)
> - เปลี่ยนชื่อ 3 คอลัมน์ (ใช้ `RENAME COLUMN` เพื่อรักษาข้อมูล):
>   `tariffPeakBahtPerKwh` → `peakEnergyRateBahtPerKwh`,
>   `tariffOffPeakBahtPerKwh` → `offPeakEnergyRateBahtPerKwh`,
>   `epcBosCostPerWp` → `epcCostPerWp`
> - เพิ่ม 13 คอลัมน์ของสูตรคำนวณ (มี `@default` เพื่อให้เพิ่มบนตารางที่มีข้อมูลได้)
> - ตารางมีทั้งหมด **46 ค่า** — ค่าที่สูตรคำนวณใช้อ่านผ่าน `toSolarSettings()` ใน `src/lib/solarCalculator.ts`

### 2.1 ข้อมูลบริษัท (หัวใบเสนอราคา)

| Field | ชนิด | Default | คำอธิบาย |
| --- | --- | --- | --- |
| `companyName` | String | บริษัท เออีเอส เอ็นเนอร์จี จำกัด (AES) | ชื่อบริษัทบนหัวเอกสาร |
| `companyTaxId` | String | 0105560123456 | เลขผู้เสียภาษี 13 หลัก |
| `companyAddress` | String | อาคารเออีเอส ทาวเวอร์ กรุงเทพฯ | ที่อยู่ในหัวเอกสาร |
| `companyPhone` | String | 02-123-4567 | เบอร์ติดต่อ |
| `companyEmail` | String | sales@aes-energy.co.th | อีเมลติดต่อ |

### 2.2 ทรัพยากรแสงอาทิตย์และสมรรถนะระบบ

| Field | หน่วย | Default | คำอธิบาย |
| --- | --- | --- | --- |
| `peakSunHours` | ชม./วัน | 4.5 | Peak Sun Hours เฉลี่ยของพื้นที่ติดตั้ง |
| `performanceRatio` | สัดส่วน | 0.80 | PR (สัดส่วนพลังงานจริง/ทฤษฎี) = สูญเสีย 20% |
| `annualDegradationPct` | %/ปี | 0.4 | แผงเสื่อมสภาพต่อปี (ใช้ทั้งสูตร PPA และกราฟรายปี) |
| `productionDaysPerYear` | วัน | 261 | จำนวนวันที่ระบบผลิตไฟได้ต่อปี |
| `systemLifetimeYears` | ปี | 25 | อายุโครงการสำหรับกระแสเงินสด/NPV |
| `co2FactorKgPerKwh` | kgCO2/kWh | 0.4999 | Emission factor ของไฟฟ้าไทย |

### 2.3 กติกาการออกแบบขนาดระบบ (สูตร sizing)

| Field | หน่วย | Default | คำอธิบาย |
| --- | --- | --- | --- |
| `workingDaysPerYear` | วัน | 261 | วันทำงานของหน้างาน → ใช้แปลงเป็นวันทำงานต่อเดือน |
| `workingUsageRatio` | สัดส่วน | 0.85 | สัดส่วนการใช้ไฟที่เกิดในช่วงเวลาทำงาน |
| `workingHoursPerDay` | ชม. | 9 | ชั่วโมงทำงานต่อวัน |
| `workingHourUtilization` | สัดส่วน | 0.80 | สัดส่วนชั่วโมงที่มีการใช้ไฟเต็มกำลัง |
| `solarCoverageRatio` | สัดส่วน | 0.80 | สัดส่วนภาระไฟที่ระบบชดเชย (ตัวคูณท้ายสูตร) |
| `minSystemKw` | kW | 30 | ขนาดระบบขั้นต่ำที่ยอมเสนอขาย |
| `dcAcRatioTarget` | ratio | 1.15 | DC/AC ที่ต้องการ |
| `dcAcRatioMin` | ratio | 0.90 | ขอบล่าง (ต่ำกว่า = อินเวอร์เตอร์ใหญ่เกินไป) |
| `dcAcRatioMax` | ratio | 1.30 | ขอบบน (สูงกว่า = อินเวอร์เตอร์จะตัดกำลัง) |
| `roofUsableAreaPct` | % | 75 | พื้นที่หลังคาใช้ได้จริงหลังหักทางเดิน/ระยะร่น |

### 2.4 ค่าไฟ TOU และการประหยัด

| Field | หน่วย | Default | คำอธิบาย |
| --- | --- | --- | --- |
| `peakEnergyRateBahtPerKwh` | บาท/kWh | 4.1839 | ค่าไฟช่วง Peak (ก่อน Ft) |
| `offPeakEnergyRateBahtPerKwh` | บาท/kWh | 2.6037 | ค่าไฟช่วง Off-Peak (ก่อน Ft) |
| `ftRateBahtPerKwh` | บาท/kWh | 0.1623 | ค่า Ft — บวกเพิ่มทั้งสองช่วง |
| `demandChargeBahtPerKw` | บาท/kW/เดือน | 132.93 | ค่า Demand |
| `peakUsageSharePct` | % | 72 | สัดส่วนพลังงานที่ถูกใช้ช่วง Peak (ที่เหลือ = Off-Peak) |
| `demandOffsetRatio` | สัดส่วน | 0.75 | สัดส่วนของ kWp ที่ช่วยลด demand ได้จริง |
| `exportRateBahtPerKwh` | บาท/kWh | 2.20 | ราคารับซื้อไฟส่วนเกิน (ยังไม่ใช้ในสูตรชุดนี้) |
| `selfConsumptionPct` | % | 90 | สัดส่วนไฟฟ้าที่ใช้เอง (ยังไม่ใช้ในสูตรชุดนี้) |
| `electricityInflationPct` | %/ปี | 3 | เงินเฟ้อค่าไฟ (สำหรับกระแสเงินสดหลายปี) |
| `discountRatePct` | % | 5 | อัตราคิดลดสำหรับ NPV/IRR |

### 2.5 ต้นทุนฝั่ง EPC

| Field | หน่วย | Default | คำอธิบาย |
| --- | --- | --- | --- |
| `epcCostPerWp` | บาท/Wp | 15 | ต้นทุนงาน EPC รวมต่อ Wp (แผง + อินเวอร์เตอร์ + BOS + ค่าแรง) |
| `epcMarginPct` | % | 15 | Margin ที่บวกจากต้นทุน |
| `panelWarrantyYears` | ปี | 25 | รับประกันแผง |
| `inverterWarrantyYears` | ปี | 10 | รับประกันอินเวอร์เตอร์ |
| `workmanshipWarrantyYears` | ปี | 5 | รับประกันงานติดตั้ง |

### 2.6 เงื่อนไขฝั่ง PPA

| Field | หน่วย | Default | คำอธิบาย |
| --- | --- | --- | --- |
| `ppaRateBahtPerKwh` | บาท/kWh | 2.90 | ราคาขายไฟแบบคงที่ (ใช้ในเอกสารสัญญา) |
| `ppaEscalationPct` | %/ปี | 0 | การปรับขึ้นราคาต่อปี |
| `ppaTermYears` | ปี | 15 | อายุสัญญา |
| `ppaDiscountPct` | % | 20 | ส่วนลดที่ลูกค้าได้ เทียบกับเงินที่ประหยัดได้ (ใช้ในสูตรเปรียบเทียบ) |
| `demandSavingDegradationPct` | %/ปี | 0 | การลดลงของค่า Demand ที่ประหยัดได้ — 0 = คงที่ทุกปี |

### 2.7 เอกสารใบเสนอราคา

| Field | หน่วย | Default | คำอธิบาย |
| --- | --- | --- | --- |
| `quotationPrefix` | ข้อความ | `QT` | คำนำหน้าเลขที่เอกสาร |
| `quotationValidDays` | วัน | 30 | อายุใบเสนอราคา |
| `vatPct` | % | 7 | ภาษีมูลค่าเพิ่ม |
| `withholdingTaxPct` | % | 3 | ภาษีหัก ณ ที่จ่าย |
| `quotationTerms` | ข้อความ (multi-line) | เงื่อนไข 5 ข้อ | ข้อความท้ายเอกสาร |

**การตรวจสอบค่าทั้งหมด** อยู่ใน `src/features/settings/schemas.ts` (`settingsUpdateSchema`)
เช่น `0.5 ≤ performanceRatio ≤ 1`, `dcAcRatioMin < dcAcRatioTarget < dcAcRatioMax`,
`offPeakEnergyRate < peakEnergyRate`, `ppaRate < peakEnergyRate`, สัดส่วนต่าง ๆ ต้องอยู่ 0–1

---

## 3. Equipment — แผงโซลาร์และอินเวอร์เตอร์

ตารางเดียว แบ่งชนิดด้วย `category` ฟิลด์เฉพาะชนิดเป็น nullable
การบังคับ "ฟิลด์ใดจำเป็นต่อชนิดใด" อยู่ที่ Zod (`src/features/equipment/schemas.ts`)

| Field | ชนิด | Nullable | คำอธิบาย |
| --- | --- | --- | --- |
| `id` | String (cuid) | — | PK |
| `code` | String | — | รหัสที่มนุษย์อ่านได้ เช่น `P-630`, `I-30` — **unique** |
| `category` | Enum | — | `PANEL` / `INVERTER` |
| `brand` | String | — | ยี่ห้อ |
| `model` | String | — | รุ่น |
| `wp` | Int | ✓ | กำลังต่อแผง (Wp) — เฉพาะ `PANEL` |
| `areaM2` | Float | ✓ | พื้นที่ต่อแผง (ตร.ม.) — เฉพาะ `PANEL` |
| `kwAc` | Float | ✓ | กำลัง AC (kW) — เฉพาะ `INVERTER` |
| `phases` | Int | ✓ | 1 หรือ 3 เฟส — เฉพาะ `INVERTER` |
| `priceBaht` | Decimal | — | ราคาต่อหน่วย (บาท) |
| `isDefault` | Boolean | — | ตัวเลือกเริ่มต้น (สูงสุด 1 ต่อ category) |
| `isActive` | Boolean | — | ปิดใช้งานแทนการลบ (preserve ประวัติ) |
| `datasheetUrl` | String | ✓ | ลิงก์ datasheet |
| `note` | String | ✓ | หมายเหตุ |
| `createdAt` / `updatedAt` | DateTime | — | timestamps |

**Constraints / Indexes**

- `@@unique([code])`
- `@@unique([brand, model])` — กันลงทะเบียนรุ่นเดิมซ้ำ
- `@@index([category, isActive])`

**ความสัมพันธ์**: ถูกอ้างถึงจาก `Project.panelId` และ `Project.inverterId` (`onDelete: SetNull`)

---

## 4. Project — โครงการ

| กลุ่ม | Field | ชนิด | คำอธิบาย |
| --- | --- | --- | --- |
| Identity | `id` | String (cuid) | PK |
| | `code` | String **unique** | เลขที่โครงการ `SP-{ปี พ.ศ.}-{running}` |
| | `name` | String | ชื่อโครงการ |
| ลูกค้า | `customerName` | String | ผู้ติดต่อ/บริษัทลูกค้า |
| | `customerPhone`, `customerEmail`, `customerAddress` | String? | ข้อมูลติดต่อ |
| หน้างาน | `siteAddress`, `province` | String? | สถานที่ติดตั้ง |
| | `roofType` | Enum? | `METAL_SHEET` / `CLAY_TILE` / `CONCRETE_FLAT` / `GROUND_MOUNT` / `OTHER` |
| | `availableRoofAreaM2` | Float? | พื้นที่หลังคาที่วัดได้ (ตร.ม.) |
| สถานะ | `status` | Enum | `DRAFT` → `DATA_READY` → `CALCULATED` → `QUOTED` → `WON` / `LOST` |
| | `commercialModel` | Enum | `EPC` หรือ `PPA` (รูปแบบที่จะเสนอ) |
| | `notes` | String? | หมายเหตุ |
| อุปกรณ์ | `panelId` / `panel` | FK? | แผงที่เลือก |
| | `inverterId` / `inverter` | FK? | อินเวอร์เตอร์ที่เลือก |
| | `inverterCount` | Int? | จำนวนอินเวอร์เตอร์ (ระบบใหญ่ขนานหลายตัว) |
| ผลออกแบบ | `panelCount` | Int? | จำนวนแผง |
| | `systemKwp` | Float? | ขนาด DC (kWp) |
| | `dcAcRatio` | Float? | DC/AC = kWp ÷ (kWAC × จำนวนอินเวอร์เตอร์) |
| ผลคำนวณ (snapshot) | `calculatedAt` | DateTime? | เวลาที่คำนวณ |
| | `annualProductionKwh` | Float? | ผลิตได้ปีแรก (kWh) |
| | `annualSavingBaht` | Decimal? | ประหยัดได้ปีแรก (บาท) |
| | `paybackYears` | Float? | ระยะคืนทุน (ปี) |
| | `co2ReductionTonsPerYear` | Float? | ลด CO₂ (ตัน/ปี) |
| | `calculationSnapshot` | Json? | ผลละเอียดทั้งหมด (ดู `docs/calculation-spec.md`) |
| ใบเสนอราคา (snapshot) | `quotationNo` | String? **unique** | เลขที่เอกสาร |
| | `quotationIssuedAt`, `quotationValidUntil` | DateTime? | วันออก / วันหมดอายุ |
| | `subtotalBaht`, `vatBaht`, `totalBaht` | Decimal? | ยอดก่อน VAT / VAT / รวมทั้งสิ้น |
| | `boqSnapshot` | Json? | รายการ BOQ ที่ freeze ไว้ |
| | `bills` | MonthlyBill[] | บิลค่าไฟ |
| | `createdAt`, `updatedAt` | DateTime | timestamps |

**Indexes**: `@@index([status, updatedAt])`, `@@index([customerName])`

> **ทำไมต้องมีทั้งคอลัมน์สรุปและ JSON**: คอลัมน์ (`systemKwp`, `paybackYears`, `totalBaht`) ใช้ sort/filter
> ในหน้ารายการโครงการ ส่วน `calculationSnapshot` / `boqSnapshot` เก็บรายละเอียดที่โครงสร้างยังไม่นิ่ง
> (กระแสเงินสดรายปี, ตารางเทียบ EPC/PPA, รายการ BOQ) — เพิ่มตัวเลขใหม่ได้โดยไม่ต้อง migrate schema

---

## 5. MonthlyBill — บิลค่าไฟรายเดือน

| Field | ชนิด | Nullable | คำอธิบาย |
| --- | --- | --- | --- |
| `id` | String (cuid) | — | PK |
| `projectId` | String | — | FK → Project (`onDelete: Cascade`) |
| `period` | String | — | เดือนรูปแบบ `YYYY-MM` (เช่น `2026-01`) |
| `peakKwh` | Float | — | หน่วยช่วง Peak |
| `offpeakKwh` | Float | — | หน่วยช่วง Off-Peak |
| `totalKwh` | Float | — | หน่วยรวมตามบิล (อาจไม่เท่า peak+offpeak ถ้ามีหน่วยอื่น) |
| `demandKw` | Float | ✓ | ความต้องการไฟฟ้าสูงสุด (kW) |
| `amountBaht` | Decimal | ✓ | ยอดเงินตามบิล (บาท) — `null` ได้เมื่อผู้ใช้กรอกเฉพาะหน่วยไฟ (ฟอร์มย่อ/CSV ที่ไม่มีคอลัมน์นี้) |
| `source` | Enum | — | `MANUAL` / `CSV_IMPORT` |
| `importedAt` | DateTime | ✓ | เวลาที่ import |
| `note` | String | ✓ | หมายเหตุ |
| `createdAt` / `updatedAt` | DateTime | — | timestamps |

**Constraints**: `@@unique([projectId, period])` — 1 โครงการมีบิลได้เดือนละ 1 ใบ (index นี้ใช้ sort ตาม period ได้ด้วย)

> **หมายเหตุ**: `amountBaht` เปลี่ยนเป็น nullable ใน migration `20261126094216_bill_amount_optional`
> (Prisma ทำ table redefinition และ copy ข้อมูลเดิมทั้งหมด) เพราะฟอร์มสร้างโครงการเก็บเฉพาะหน่วยไฟ + demand

**ทำไม `period` เป็น String**: เรียงตามตัวอักษร = เรียงตามเวลา, ตรงกับรูปแบบใน CSV ที่ฝ่ายขายได้รับ,
และไม่ต้องกังวลเรื่อง timezone ของ `DateTime` (ข้อแลกเปลี่ยน: ต้อง normalize เป็น `YYYY-MM` ก่อนบันทึก)

---

## 6. รูปแบบไฟล์ CSV บิลค่าไฟ

ไฟล์ตัวอย่าง: [`prisma/seed-data/bills.example.csv`](../prisma/seed-data/bills.example.csv)

```csv
month,peak_kwh,offpeak_kwh,total_kwh,demand_kw,amount_baht
2026-01,5084,3116,8200,52,40261.21
2026-02,5332,3268,8600,54,42148.85
2026-03,6076,3724,9800,60,47811.77
```

| คอลัมน์ | ชนิด | จำเป็น | กติกา |
| --- | --- | --- | --- |
| `month` | string | ✅ | `YYYY-MM` (รับ `2026-1` แล้ว normalize เป็น `2026-01`) ต้องไม่ซ้ำกันในไฟล์ |
| `peak_kwh` | number | ✅ | ≥ 0 |
| `offpeak_kwh` | number | ✅ | ≥ 0 |
| `total_kwh` | number | ✅ | > 0 — ถ้าไม่เท่ากับ `peak+offpeak` เกิน 0.5% จะได้ **warning** (ไม่ block) |
| `demand_kw` | number | — | ≥ 0, เว้นว่างได้ (เก็บเป็น `null`) |
| `amount_baht` | number | ✅ | > 0, ทศนิยม 2 ตำแหน่ง |

**รายละเอียดที่ตัวแปลงรองรับ** (`src/features/bills/csv.ts`)

- BOM (`\uFEFF`) ที่ติดมากับไฟล์จาก Excel, ชื่อคอลัมน์ตัวพิมพ์ใหญ่/เล็ก, ช่องว่างหัวท้าย
- ตัวคั่นหลักพัน `,` และสัญลักษณ์ `฿` ในช่องตัวเลข
- เก็บ error **ทุกบรรทัด** แล้วคืนพร้อมกัน (ไม่หยุดที่บรรทัดแรก) เพื่อให้ UI แสดงตารางให้แก้ทีเดียว
- คืน `{ ok, bills, errors, warnings }` — `errors` = ห้ามบันทึก, `warnings` = บันทึกได้แต่ควรตรวจ
- แถวที่ผิดจะไม่ถูกนับว่า "จองเดือน" ทำให้แถวถัดไปของเดือนเดียวกันยังถูกต้องได้

---

## 7. Seed data

| ไฟล์ | เนื้อหา | พฤติกรรม |
| --- | --- | --- |
| `src/features/settings/defaults.ts` | `DEFAULT_SETTINGS` 46 ค่า + `SETTINGS_ID` | สร้างเมื่อยังไม่มี; ไม่ทับค่าที่แก้ไว้ (`SEED_FORCE=1` เพื่อทับ) |
| `prisma/seed-data/equipment.json` | แผง 3 รุ่น + อินเวอร์เตอร์ 4 รุ่น | upsert ตาม `code`; `default: true` → `isDefault` (1 ต่อ category) |
| `prisma/seed-data/bills.example.csv` | บิล 12 เดือน ปี 2026 | ใช้เฉพาะเมื่อ `SEED_DEMO=1` → สร้างโครงการ `SP-2026-0001` |

`equipment.json` ถูกตรวจด้วย `equipmentCatalogSchema` (Zod) ก่อนเขียนลง DB —
ถ้าไฟล์ผิดรูปแบบ seed จะหยุดพร้อมบอกบรรทัด/ฟิลด์ที่ผิด

**ข้อมูลตัวอย่างเป็นข้อมูลสมมติทั้งหมด** (ยี่ห้อ ราคา และตัวเลขค่าไฟ) เพื่อการทดสอบเท่านั้น
