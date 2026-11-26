# Calculation Spec — สูตรคำนวณของระบบ

เอกสารนี้อธิบายสูตรที่ใช้งานจริงใน [`src/lib/solarCalculator.ts`](../src/lib/solarCalculator.ts)
และวิธีที่ [`src/features/calculation/service.ts`](../src/features/calculation/service.ts) นำผลไปบันทึก

> **หลักการ:** สูตรทั้งหมดเป็น pure function และ **ไม่มีตัวเลขทางธุรกิจฝังในโค้ด**
> ทุกค่าอ่านจาก `SolarCalculationSettings` ซึ่งมาจากตาราง `Setting`
> ตัวเลขที่เหลือมีเฉพาะค่าคงที่ของการแปลงหน่วย (`1000` W/kW, `100` %, `12` เดือน)

---

## 1. อินพุต

| กลุ่ม | แหล่งข้อมูล | ใช้ทำอะไร |
| --- | --- | --- |
| การใช้ไฟ | `MonthlyBill` (12 เดือน) | `monthlyAverageKwh` = Σ`totalKwh` ÷ จำนวนเดือน, `monthlyBillDemandKw[]` = `demandKw` ของแต่ละเดือน |
| อุปกรณ์ | `Equipment` (ผ่าน `Project.panel` / `Project.inverter`) | `panelWatt` = `wp`, `inverterAcKw` = `kwAc`, `inverterCount` |
| ค่าคงที่ | `Setting` (singleton) | ทุกค่าที่มีหน่วย (%/วัน/ชั่วโมง/บาท/kW) |

ค่า Setting ที่สูตรใช้ (23 ตัว) — ดูรายละเอียดและ default ที่ [`docs/data-model.md`](./data-model.md#2-setting--ค่าคงที่ของสูตรคำนวณ)

```
การผลิต:      peakSunHours, productionDaysPerYear, annualDegradationPct
การออกแบบ:    workingDaysPerYear, workingUsageRatio, workingHoursPerDay,
              workingHourUtilization, solarCoverageRatio, minSystemKw,
              dcAcRatioMin, dcAcRatioMax
ค่าไฟ:        peakEnergyRateBahtPerKwh, offPeakEnergyRateBahtPerKwh, ftRateBahtPerKwh,
              demandChargeBahtPerKw, peakUsageSharePct, demandOffsetRatio
EPC:          epcCostPerWp, epcMarginPct
PPA:          ppaTermYears, ppaDiscountPct, demandSavingDegradationPct
```

---

## 2. สูตรที่ 1 — ขนาดระบบที่แนะนำ (kW)

`calculateSystemSizing(monthlyAverageKwh, settings)`

```
วันทำงานต่อเดือน   = workingDaysPerYear / 12
ไฟใช้ช่วงทำงาน/วัน = (monthlyAverageKwh × workingUsageRatio) / วันทำงานต่อเดือน

ขนาดดิบ (kW) = (ไฟใช้ช่วงทำงาน/วัน ÷ (workingHoursPerDay × workingHourUtilization)) × solarCoverageRatio
systemKw     = max( ceil(ขนาดดิบ), minSystemKw )
```

- `workingHourUtilization` (0.8) และ `solarCoverageRatio` (0.8) เป็นคนละนโยบาย
  แม้ค่า default จะตัดกันเหลือ `ไฟใช้ต่อวัน ÷ 9`
- ถ้าติดขั้นต่ำ `isMinSystemSizeApplied = true` และ service จะใส่ warning ให้ผู้ขายเห็น

---

## 3. สูตรที่ 2 — จำนวนแผง, kWp จริง, DC/AC

`calculatePanelConfiguration({ systemKw, panelWatt, inverterAcKw, inverterCount, settings })`

```
panelCount      = ceil(systemKw × 1000 / panelWatt)
actualKwp       = panelCount × panelWatt / 1000
totalInverterKw = inverterAcKw × inverterCount
dcAcRatio       = actualKwp / totalInverterKw
```

| เงื่อนไข | `status` | ข้อความเตือน |
| --- | --- | --- |
| `dcAcRatio < dcAcRatioMin` (0.9) | `UNDERSIZED` | อินเวอร์เตอร์ใหญ่เกินไป |
| `dcAcRatioMin ≤ ratio ≤ dcAcRatioMax` | `OK` | — |
| `dcAcRatio > dcAcRatioMax` (1.3) | `OVERLOADED` | อินเวอร์เตอร์จะตัดกำลัง |

ขอบเขตทั้งสองอ่านจาก Setting (`dcAcRatioMin`, `dcAcRatioMax`) — ค่า 0.9 และ 1.3 ถือว่าปกติ

---

## 4. สูตรที่ 3 — พลังงานและเงินที่ประหยัดได้

### 4.1 พลังงานปีแรก

`calculateProduction(actualKwp, settings)`

```
year1ProductionKwh = actualKwp × peakSunHours × productionDaysPerYear
year1PeakKwh       = year1ProductionKwh × peakUsageSharePct/100
year1OffPeakKwh    = year1ProductionKwh − year1PeakKwh
```

### 4.2 มูลค่าไฟฟ้า

`calculateFirstYearSavings({ year1PeakKwh, year1OffPeakKwh, actualKwp, monthlyBillDemandKw, settings })`

```
peakRate    = peakEnergyRateBahtPerKwh + ftRateBahtPerKwh
offPeakRate = offPeakEnergyRateBahtPerKwh + ftRateBahtPerKwh

energySavingBaht = peakKwh × peakRate + offPeakKwh × offPeakRate
```

### 4.3 ค่า Demand ที่ลดได้

```
maxOffsetKw = demandOffsetRatio × actualKwp            (0.75 × kWp)

แต่ละเดือน m: offsetKw(m) = min(maxOffsetKw, billDemandKw(m))
              saving(m)   = offsetKw(m) × demandChargeBahtPerKw

demandSavingBaht = Σ saving(m)  (รวมทุกเดือนที่ส่งมา — ปกติ 12 เดือน)
totalSavingBaht  = energySavingBaht + demandSavingBaht
```

- ค่า Demand ลดได้ไม่เกินความต้องการจริงของเดือนนั้น
- ถ้าเดือนไหนไม่มี `demandKw` จะถูกนับเป็น 0 และ service จะเตือนถ้าบิลไม่ครบ 12 เดือน

---

## 5. สูตรที่ 4 — EPC

`calculateEpc({ actualKwp, firstYearSavingBaht, settings })`

```
costBaht         = epcCostPerWp × actualKwp × 1000
sellingPriceBaht = costBaht × (1 + epcMarginPct/100)
paybackYears     = round1( sellingPriceBaht / firstYearSavingBaht )   // null ถ้าประหยัดได้ 0
```

ระยะคืนทุนเป็นแบบ **simple payback** (ไม่คิดมูลค่าเวลา)

---

## 6. สูตรที่ 5 — PPA (15 ปี, ส่วนลด 20%)

`calculatePpa({ year1EnergySavingBaht, year1DemandSavingBaht, year1ProductionKwh, settings })`

```
สำหรับปี n = 1..ppaTermYears:
  productionKwh(n)  = year1ProductionKwh   × (1 − annualDegradationPct/100)^(n−1)
  energySaving(n)   = year1EnergySaving    × (1 − annualDegradationPct/100)^(n−1)
  demandSaving(n)   = year1DemandSaving    × (1 − demandSavingDegradationPct/100)^(n−1)

  totalSaving(n)    = energySaving(n) + demandSaving(n)
  customerSaving(n) = totalSaving(n) × ppaDiscountPct/100

customerSavingYear1  = customerSaving(1)
customerSavingTotal  = Σ customerSaving(n)
```

**ค่า Demand คงที่ทุกปี** — `demandSavingDegradationPct` default = 0 เพราะความสามารถลด peak demand
ขึ้นกับกำลังติดตั้ง ไม่ได้ลดลงตามผลผลิต kWh (ถ้าต้องการให้ลดลงด้วย ให้ตั้งเป็น 0.4 ใน Setting)

---

## 7. ตัวอย่างตัวเลข (โครงการ demo)

ข้อมูล: บิล 12 เดือน ปี 2026 (112,350 kWh/ปี, demand 52–67 kW), แผง P-630, อินเวอร์เตอร์ I-40 ×1

| ขั้น | ผลลัพธ์ |
| --- | --- |
| ไฟใช้ช่วงทำงาน | 365.89 kWh/วัน |
| ขนาดดิบ → ระบบ | 40.65 → **41 kW** |
| จำนวนแผง | ceil(41,000/630) = **66 แผ่น** → **41.58 kWp** |
| DC/AC | 41.58 / 40 = **1.0395 → ปกติ** |
| พลังงานปีแรก | 41.58 × 4.5 × 261 = **48,835.71 kWh** |
| Peak / Off-Peak | 35,161.71 / 13,674.00 kWh |
| มูลค่าไฟ | 35,161.71×4.3462 + 13,674.00×2.766 = **190,642.11 บาท** |
| ค่า Demand | min(31.185, demand)×132.93 × 12 = **49,745.04 บาท** |
| ประหยัดปีแรก | **240,387.15 บาท** |
| EPC | ต้นทุน 623,700 → ราคาขาย **717,255** → คืนทุน **3.0 ปี** |
| PPA 15 ปี | ปีแรก **48,077.43** → ตลอดสัญญา **705,421.80 บาท** |

ตัวเลขชุดนี้ถูกใช้เป็นชุดทดสอบใน [`src/lib/solarCalculator.test.ts`](../src/lib/solarCalculator.test.ts)

---

## 8. Snapshot ที่บันทึกลง `Project.calculationSnapshot`

service เขียนค่าเป็น JSON ตาม interface `CalculationSnapshot`:

```jsonc
{
  "version": 1,
  "calculatedAt": "2026-11-26T09:20:00.000Z",
  "inputs": {
    "monthlyAverageKwh": 9362.5,
    "billMonths": 12,
    "monthlyBillDemandKw": [52, 54, 60, 67, 66, 61, 59, 59, 60, 61, 56, 54],
    "panelCode": "P-630",
    "panelWatt": 630,
    "inverterCode": "I-40",
    "inverterAcKw": 40,
    "inverterCount": 1,
    "settings": { "...": "ค่า Setting ทั้งชุดที่ใช้คำนวณ (snapshot)" }
  },
  "sizing":    { "dailyWorkingUsageKwh": 365.89, "rawSystemKw": 40.6545, "systemKw": 41, "isMinSystemSizeApplied": false },
  "panels":    { "panelCount": 66, "actualKwp": 41.58, "totalInverterKw": 40, "dcAcRatio": 1.0395, "status": "OK", "warning": null },
  "production":{ "year1ProductionKwh": 48835.71, "year1PeakKwh": 35161.71, "year1OffPeakKwh": 13674 },
  "savings":   { "energySavingBaht": 190642.11, "demandSavingBaht": 49745.04, "totalSavingBaht": 240387.15, "monthlyDemandSavings": ["..."] },
  "epc":       { "costBaht": 623700, "sellingPriceBaht": 717255, "paybackYears": 3 },
  "ppa":       { "termYears": 15, "discountPct": 20, "customerSavingYear1Baht": 48077.43, "customerSavingTotalBaht": 705421.8, "years": ["..."] },
  "co2ReductionTonsPerYear": 24.41,
  "warnings":  []
}
```

นอกจาก snapshot แล้ว service ยังเขียนคอลัมน์สรุปที่หน้ารายการต้องใช้:
`panelCount`, `systemKwp`, `dcAcRatio`, `calculatedAt`, `annualProductionKwh`,
`annualSavingBaht`, `paybackYears`, `co2ReductionTonsPerYear` และเลื่อน `status` เป็น `CALCULATED`
(เฉพาะโครงการที่ยังอยู่สถานะ `DRAFT` / `DATA_READY` — ไม่ downgrade ใบที่ออกแล้ว)

---

## 9. การปัดเศษและรูปแบบตัวเลข

| ค่า | ตำแหน่ง | เหตุผล |
| --- | --- | --- |
| เงิน (บาท) | 2 | หน่วยสตางค์ + กัน float artifact เช่น `623699.9999999999` |
| อัตราค่าไฟ (บาท/kWh) | 4 | ตามหลักที่การไฟฟ้าใช้ |
| `paybackYears` | 1 | ตามสเปก |
| kWh / kW / ratio | ไม่ปัด (คืนค่าดิบ) | ให้ชั้นแสดงผลปัดเอง ไม่ให้ error สะสม |

ค่า CO₂ คำนวณใน service: `year1ProductionKwh × co2FactorKgPerKwh ÷ 1000` (kg → ton)

---

## 10. กติกาการทดสอบ

- `src/lib/solarCalculator.test.ts` — 29 tests ครอบคลุม sizing, panel/DC-AC (รวมขอบเขต 0.9/1.3),
  production, savings (รวมเพดาน demand), EPC, PPA, helper และการตรวจค่าอินพุต
- รันด้วย `npm test` (Vitest) — ไม่ต้องต่อฐานข้อมูล
- ถ้าแก้สูตร ต้องอัปเดตตัวเลขในเอกสารนี้และใน test ให้ตรงกัน
