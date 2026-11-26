import { describe, expect, it } from "vitest";
import { calculatePpaCompanyFinance } from "./ppa-finance";

describe("calculatePpaCompanyFinance", () => {
  it("คำนวณ NPV, IRR และระยะคืนทุนได้ถูกต้อง และหักค่าเปลี่ยนอินเวอร์เตอร์ปีที่ 12", () => {
    const res = calculatePpaCompanyFinance({
      actualKwp: 100,
      year1EnergySavingsBaht: 450_000,
      annualDemandSavingsBaht: 120_000,
    });

    expect(res.capex).toBe(1_500_000);
    expect(res.cashFlows).toHaveLength(15);
    expect(res.cashFlows[11].inverterReplacement).toBe(300_000); // ปีที่ 12 (index 11)
    expect(res.npv).toBeGreaterThan(0);
    expect(res.irrPct).toBeGreaterThan(7);
    expect(res.paybackYears).not.toBeNull();
  });
});