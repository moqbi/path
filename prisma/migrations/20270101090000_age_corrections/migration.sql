-- طلباتُ تصحيح تاريخ الميلاد (القاعدة ٥٠٣).
CREATE TABLE "AgeCorrection" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "requested" DATE NOT NULL,
    "note" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'PENDING',
    "reason" TEXT,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AgeCorrection_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AgeCorrection_state_createdAt_idx" ON "AgeCorrection"("state", "createdAt");
CREATE INDEX "AgeCorrection_userId_createdAt_idx" ON "AgeCorrection"("userId", "createdAt");
-- طلبٌ معلّقٌ واحدٌ لكلّ حساب.
CREATE UNIQUE INDEX "AgeCorrection_one_pending" ON "AgeCorrection"("userId") WHERE "state" = 'PENDING';
ALTER TABLE "AgeCorrection" ADD CONSTRAINT "AgeCorrection_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AgeCorrection" ADD CONSTRAINT "AgeCorrection_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
