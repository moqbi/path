-- إيقافُ الحساب شهرين ثمّ الحذف (القاعدة ٥٤٨).
ALTER TABLE "User" ADD COLUMN "deactivatedAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "deleteAfter" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "deactivateWarnedAt" TIMESTAMP(3);
CREATE INDEX "User_deleteAfter_idx" ON "User"("deleteAfter");
