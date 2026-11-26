/** Type ของเอกสารใบเสนอราคา (ใช้ฝั่ง server ทั้งหมด) */

export type QuotationLine = {
  no: number;
  title: string;
  detail: string;
  qty: number;
  unit: string;
  /** ราคาต่อหน่วย (บาท) */
  unitPriceBaht: number;
  /** ราคารวม (บาท) */
  totalBaht: number;
};

export type QuotationCompany = {
  name: string;
  taxId: string;
  address: string;
  phone: string;
  email: string;
};

export type QuotationCustomer = {
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
};

export type QuotationData = {
  documentNo: string;
  /** ISO string — ให้หน้าจอจัดรูปแบบวันที่เอง */
  issueDate: string;
  validUntil: string;

  company: QuotationCompany;
  customer: QuotationCustomer;
  project: {
    code: string;
    name: string;
    siteAddress: string | null;
    province: string | null;
  };

  system: {
    kwp: number;
    panelCount: number;
    panelLabel: string;
    inverterLabel: string;
    inverterCount: number;
    dcAcRatio: number;
    year1ProductionKwh: number;
  };

  boq: QuotationLine[];
  subtotalBaht: number;
  vatPct: number;
  vatBaht: number;
  grandTotalBaht: number;
  /** true = ต้นทุนอุปกรณ์สูงกว่าราคาขาย จนส่วนติดตั้งถูกปรับเป็น 0 */
  installationClamped: boolean;

  epc: {
    sellingPriceBaht: number;
    paybackYears: number | null;
    /** เงินที่ประหยัดได้ปีแรก (ฝั่ง EPC = เจ้าของได้ผลประหยัดเต็ม) */
    year1SavingBaht: number;
    /** ผลประหยัดรวมตลอดอายุสัญญา PPA (ใช้เป็นกรอบ 15 ปีเดียวกันเพื่อเทียบ) */
    lifetimeSavingBaht: number;
  };

  /** สมมติฐานที่ใช้ในเอกสาร (แสดงเป็นหมายเหตุท้ายตารางสรุป) */
  degradationPct: number;

  ppa: {
    termYears: number;
    discountPct: number;
    customerSavingYear1Baht: number;
    customerSavingTotalBaht: number;
  };

  quotationTerms: string;
  withholdingTaxPct: number;
  warnings: string[];
};
