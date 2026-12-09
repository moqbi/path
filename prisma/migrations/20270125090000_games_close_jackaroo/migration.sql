-- «إنهاء ونشر النتيجة» وجاكارو (القاعدة ٥٤٤).
ALTER TYPE "GameKind" ADD VALUE 'JACKAROO';

ALTER TABLE "Game" ADD COLUMN "closedAt" TIMESTAMP(3);
