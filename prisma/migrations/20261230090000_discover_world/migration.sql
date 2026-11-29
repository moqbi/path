-- القاعدة ٥٠١: «اكتشف العالم» والعمر.
ALTER TABLE "User" ADD COLUMN "birthDate" DATE;
ALTER TABLE "User" ADD COLUMN "ageSource" TEXT;
ALTER TABLE "User" ADD COLUMN "appleAgeLow" INTEGER;
ALTER TABLE "User" ADD COLUMN "appleAgeHigh" INTEGER;
ALTER TABLE "User" ADD COLUMN "ageCheckedAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "ageReview" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN "discoverOn" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN "discoverAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "discoverHidden" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN "discoverBanned" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN "discoverBoost" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Friendship" ADD COLUMN "source" TEXT;
ALTER TABLE "PendingSignup" ADD COLUMN "birthDate" DATE;

CREATE TABLE "DiscoverConsent" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "version" TEXT NOT NULL,
  "text" TEXT NOT NULL,
  "via" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DiscoverConsent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "DiscoverConsent_userId_createdAt_idx" ON "DiscoverConsent"("userId", "createdAt");
ALTER TABLE "DiscoverConsent" ADD CONSTRAINT "DiscoverConsent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
