-- «آثار لايت» (القاعدة ٥٨٣)
ALTER TABLE "User" ADD COLUMN "isLite" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN "liteUntil" TIMESTAMP(3);
