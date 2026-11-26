-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_MonthlyBill" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "peakKwh" REAL NOT NULL,
    "offpeakKwh" REAL NOT NULL,
    "totalKwh" REAL NOT NULL,
    "demandKw" REAL,
    "amountBaht" DECIMAL,
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "importedAt" DATETIME,
    "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "MonthlyBill_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_MonthlyBill" ("amountBaht", "createdAt", "demandKw", "id", "importedAt", "note", "offpeakKwh", "peakKwh", "period", "projectId", "source", "totalKwh", "updatedAt") SELECT "amountBaht", "createdAt", "demandKw", "id", "importedAt", "note", "offpeakKwh", "peakKwh", "period", "projectId", "source", "totalKwh", "updatedAt" FROM "MonthlyBill";
DROP TABLE "MonthlyBill";
ALTER TABLE "new_MonthlyBill" RENAME TO "MonthlyBill";
CREATE UNIQUE INDEX "MonthlyBill_projectId_period_key" ON "MonthlyBill"("projectId", "period");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
