-- لحظةٌ تُشارك في رسالةٍ خاصّة (القاعدة ٥٤٦).
ALTER TABLE "Message" ADD COLUMN "momentId" TEXT;
ALTER TABLE "Message" ADD CONSTRAINT "Message_momentId_fkey" FOREIGN KEY ("momentId") REFERENCES "Moment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Message_momentId_idx" ON "Message"("momentId");
