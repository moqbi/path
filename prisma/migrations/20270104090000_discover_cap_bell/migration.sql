-- جرسُ «تقدر ترسل طلبات من جديد» في «اكتشف العالم» (القاعدة ٥١٣).
ALTER TABLE "User" ADD COLUMN "discoverCapAt" TIMESTAMP(3);
-- التثبيتُ صار تشغيلاً وإطفاءً: ما كان رفعاً متراكماً يصير تثبيتاً واحداً.
UPDATE "User" SET "discoverBoost" = 1 WHERE "discoverBoost" > 1;
UPDATE "User" SET "discoverBoost" = 0 WHERE "discoverBoost" < 0;
