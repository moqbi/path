-- رفضُ طلب الاكتشاف ومهلتُه (القاعدة ٥٠٤).
CREATE TABLE "DiscoverDecline" (
    "requesterId" TEXT NOT NULL,
    "addresseeId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DiscoverDecline_pkey" PRIMARY KEY ("requesterId","addresseeId")
);
CREATE INDEX "DiscoverDecline_addresseeId_idx" ON "DiscoverDecline"("addresseeId");
ALTER TABLE "DiscoverDecline" ADD CONSTRAINT "DiscoverDecline_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DiscoverDecline" ADD CONSTRAINT "DiscoverDecline_addresseeId_fkey" FOREIGN KEY ("addresseeId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
