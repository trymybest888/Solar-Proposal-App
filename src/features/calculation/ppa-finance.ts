export type PpaFinanceInput = {
  actualKwp: number;
  /** มูลค่าไฟที่ประหยัดได้ในปีแรก (บาท) — ยังไม่รวม Demand */
  year1EnergySavingsBaht: number;
  /** ค่า Demand ที่ลดได้รวมทั้งปี (บาท) */
  annualDemandSavingsBaht: number;
  /** ต้นทุนระบบ (บาท/วัตต์) ค่าเริ่มต้น 15 */
  costPerWatt?: number;
  /** ส่วนลดให้ลูกค้า (เช่น 0.20 = 20%) */
  ppaDiscountRate?: number;
  /** อายุสัญญา (ปี) ค่าเริ่มต้น 15 */
  contractYears?: number;
  /** อัตราเสื่อมสภาพแผงต่อปี ค่าเริ่มต้น 0.004 (0.4%) */
  degradationRate?: number;
  /** อัตราคิดลดสำหรับ NPV ค่าเริ่มต้น 0.07 (7%) */
  discountRate?: number;
  /** ค่า O&M (บาท/วัตต์/ปี) ค่าเริ่มต้น 0.4 */
  omPerWattPerYear?: number;
  /** ค่าประกันต่อปี (% ของเงินลงทุน) ค่าเริ่มต้น 0.003 (0.3%) */
  insuranceRate?: number;
  /** ปีที่เปลี่ยนอินเวอร์เตอร์ ค่าเริ่มต้น 12 */
  inverterReplaceYear?: number;
  /** ค่าเปลี่ยนอินเวอร์เตอร์ (บาท/วัตต์) ค่าเริ่มต้น 3 */
  inverterReplacePerWatt?: number;
};

export type PpaYearlyCashFlow = {
  year: number;
  revenue: number;
  omCost: number;
  insuranceCost: number;
  inverterReplacement: number;
  netCashFlow: number;
  cumulativeCashFlow: number;
};

export type PpaFinanceResult = {
  capex: number;
  npv: number;
  irrPct: number | null;
  paybackYears: number | null;
  totalNetProfit: number;
  cashFlows: PpaYearlyCashFlow[];
};

/** คำนวณ NPV จากกระแสเงินสดปี 0..N */
function calculateNpv(cashFlows: number[], rate: number): number {
  return cashFlows.reduce((sum, cf, year) => sum + cf / Math.pow(1 + rate, year), 0);
}

/** หา IRR ด้วยวิธี Bisection (เสถียร ไม่แกว่ง และอธิบายง่าย) */
function calculateIrr(cashFlows: number[]): number | null {
  let low = -0.99;
  let high = 5.0; // สูงสุด 500%

  const npvLow = calculateNpv(cashFlows, low);
  const npvHigh = calculateNpv(cashFlows, high);
  if (npvLow * npvHigh > 0) return null; // ไม่มีจุดตัดศูนย์ในช่วงนี้

  for (let i = 0; i < 100; i++) {
    const mid = (low + high) / 2;
    const npvMid = calculateNpv(cashFlows, mid);
    if (Math.abs(npvMid) < 1e-6) return mid;

    if (npvLow * npvMid < 0) {
      high = mid;
    } else {
      low = mid;
    }
  }
  return (low + high) / 2;
}

export function calculatePpaCompanyFinance(input: PpaFinanceInput): PpaFinanceResult {
  const {
    actualKwp,
    year1EnergySavingsBaht,
    annualDemandSavingsBaht,
    costPerWatt = 15,
    ppaDiscountRate = 0.2,
    contractYears = 15,
    degradationRate = 0.004,
    discountRate = 0.07,
    omPerWattPerYear = 0.4,
    insuranceRate = 0.003,
    inverterReplaceYear = 12,
    inverterReplacePerWatt = 3,
  } = input;

  const totalWatts = actualKwp * 1000;
  const capex = costPerWatt * totalWatts;
  const annualOm = omPerWattPerYear * totalWatts;
  const annualInsurance = capex * insuranceRate;
  const inverterReplaceCost = inverterReplacePerWatt * totalWatts;

  // บริษัทได้รายได้จากค่าไฟที่ลูกค้าจ่ายหลังหักส่วนลด 20% (= 80% ของมูลค่าที่ประหยัดได้)
  const companyRevenueShare = 1 - ppaDiscountRate;

  const rawCashFlows: number[] = [-capex];
  const cashFlows: PpaYearlyCashFlow[] = [];

  let cumulative = -capex;
  let paybackYears: number | null = null;

  for (let year = 1; year <= contractYears; year++) {
    const degradationFactor = Math.pow(1 - degradationRate, year - 1);
    const grossSavings = year1EnergySavingsBaht * degradationFactor + annualDemandSavingsBaht;
    const revenue = grossSavings * companyRevenueShare;
    const inverterReplacement = year === inverterReplaceYear ? inverterReplaceCost : 0;

    const netCashFlow = revenue - annualOm - annualInsurance - inverterReplacement;
    const prevCumulative = cumulative;
    cumulative += netCashFlow;

    // หาระยะคืนทุนแบบละเอียด (ทศนิยม 1 ตำแหน่ง) ในปีแรกที่กระแสเงินสดสะสม >= 0
    if (paybackYears === null && cumulative >= 0 && netCashFlow > 0) {
      const fraction = Math.abs(prevCumulative) / netCashFlow;
      paybackYears = Number((year - 1 + fraction).toFixed(1));
    }

    rawCashFlows.push(netCashFlow);
    cashFlows.push({
      year,
      revenue,
      omCost: annualOm,
      insuranceCost: annualInsurance,
      inverterReplacement,
      netCashFlow,
      cumulativeCashFlow: cumulative,
    });
  }

  const npv = calculateNpv(rawCashFlows, discountRate);
  const irr = calculateIrr(rawCashFlows);

  return {
    capex,
    npv,
    irrPct: irr !== null ? Number((irr * 100).toFixed(2)) : null,
    paybackYears,
    totalNetProfit: cumulative,
    cashFlows,
  };
}