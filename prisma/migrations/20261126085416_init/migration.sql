-- CreateTable
CREATE TABLE "Setting" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "companyName" TEXT NOT NULL,
    "companyTaxId" TEXT NOT NULL,
    "companyAddress" TEXT NOT NULL,
    "companyPhone" TEXT NOT NULL,
    "companyEmail" TEXT NOT NULL,
    "peakSunHours" REAL NOT NULL,
    "performanceRatio" REAL NOT NULL,
    "annualDegradationPct" REAL NOT NULL,
    "systemLifetimeYears" INTEGER NOT NULL,
    "co2FactorKgPerKwh" REAL NOT NULL,
    "dcAcRatioTarget" REAL NOT NULL,
    "dcAcRatioMin" REAL NOT NULL,
    "dcAcRatioMax" REAL NOT NULL,
    "roofUsableAreaPct" REAL NOT NULL,
    "tariffPeakBahtPerKwh" REAL NOT NULL,
    "tariffOffPeakBahtPerKwh" REAL NOT NULL,
    "exportRateBahtPerKwh" REAL NOT NULL,
    "selfConsumptionPct" REAL NOT NULL,
    "electricityInflationPct" REAL NOT NULL,
    "discountRatePct" REAL NOT NULL,
    "epcBosCostPerWp" REAL NOT NULL,
    "epcMarginPct" REAL NOT NULL,
    "panelWarrantyYears" INTEGER NOT NULL,
    "inverterWarrantyYears" INTEGER NOT NULL,
    "workmanshipWarrantyYears" INTEGER NOT NULL,
    "ppaRateBahtPerKwh" REAL NOT NULL,
    "ppaEscalationPct" REAL NOT NULL,
    "ppaTermYears" INTEGER NOT NULL,
    "quotationPrefix" TEXT NOT NULL,
    "quotationValidDays" INTEGER NOT NULL,
    "vatPct" REAL NOT NULL,
    "withholdingTaxPct" REAL NOT NULL,
    "quotationTerms" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Equipment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "brand" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "wp" INTEGER,
    "areaM2" REAL,
    "kwAc" REAL,
    "phases" INTEGER,
    "priceBaht" DECIMAL NOT NULL DEFAULT 0,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "datasheetUrl" TEXT,
    "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Project" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "customerName" TEXT NOT NULL,
    "customerPhone" TEXT,
    "customerEmail" TEXT,
    "customerAddress" TEXT,
    "siteAddress" TEXT,
    "province" TEXT,
    "roofType" TEXT,
    "availableRoofAreaM2" REAL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "commercialModel" TEXT NOT NULL DEFAULT 'EPC',
    "notes" TEXT,
    "panelId" TEXT,
    "inverterId" TEXT,
    "panelCount" INTEGER,
    "systemKwp" REAL,
    "dcAcRatio" REAL,
    "calculatedAt" DATETIME,
    "annualProductionKwh" REAL,
    "annualSavingBaht" DECIMAL,
    "paybackYears" REAL,
    "co2ReductionTonsPerYear" REAL,
    "calculationSnapshot" JSONB,
    "quotationNo" TEXT,
    "quotationIssuedAt" DATETIME,
    "quotationValidUntil" DATETIME,
    "subtotalBaht" DECIMAL,
    "vatBaht" DECIMAL,
    "totalBaht" DECIMAL,
    "boqSnapshot" JSONB,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Project_panelId_fkey" FOREIGN KEY ("panelId") REFERENCES "Equipment" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Project_inverterId_fkey" FOREIGN KEY ("inverterId") REFERENCES "Equipment" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MonthlyBill" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "peakKwh" REAL NOT NULL,
    "offpeakKwh" REAL NOT NULL,
    "totalKwh" REAL NOT NULL,
    "demandKw" REAL,
    "amountBaht" DECIMAL NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "importedAt" DATETIME,
    "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "MonthlyBill_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "Equipment_code_key" ON "Equipment"("code");

-- CreateIndex
CREATE INDEX "Equipment_category_isActive_idx" ON "Equipment"("category", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "Equipment_brand_model_key" ON "Equipment"("brand", "model");

-- CreateIndex
CREATE UNIQUE INDEX "Project_code_key" ON "Project"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Project_quotationNo_key" ON "Project"("quotationNo");

-- CreateIndex
CREATE INDEX "Project_status_updatedAt_idx" ON "Project"("status", "updatedAt");

-- CreateIndex
CREATE INDEX "Project_customerName_idx" ON "Project"("customerName");

-- CreateIndex
CREATE UNIQUE INDEX "MonthlyBill_projectId_period_key" ON "MonthlyBill"("projectId", "period");
