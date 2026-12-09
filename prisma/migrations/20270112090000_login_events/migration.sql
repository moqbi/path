-- سجلّ الدخول والأجهزة وتنبيه الجهاز الجديد (القاعدة ٥٤٠).
CREATE TYPE "LoginKind" AS ENUM ('LOGIN', 'LOGOUT', 'REVOKED', 'SECURED');
ALTER TYPE "EmailTokenKind" ADD VALUE 'SECURE';

ALTER TABLE "User" ADD COLUMN "sessionsResetAt" TIMESTAMP(3);
ALTER TABLE "RefreshToken" ADD COLUMN "deviceKey" TEXT, ADD COLUMN "label" TEXT;

CREATE TABLE "LoginEvent" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "LoginKind" NOT NULL DEFAULT 'LOGIN',
    "method" TEXT NOT NULL DEFAULT '',
    "platform" TEXT NOT NULL DEFAULT '',
    "label" TEXT NOT NULL DEFAULT '',
    "device" TEXT NOT NULL DEFAULT '',
    "family" TEXT,
    "newDevice" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LoginEvent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "LoginEvent_userId_createdAt_idx" ON "LoginEvent"("userId", "createdAt");
CREATE INDEX "LoginEvent_userId_device_idx" ON "LoginEvent"("userId", "device");
CREATE INDEX "LoginEvent_family_idx" ON "LoginEvent"("family");
ALTER TABLE "LoginEvent" ADD CONSTRAINT "LoginEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
