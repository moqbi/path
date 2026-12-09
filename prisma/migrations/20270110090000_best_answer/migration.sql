-- أفضلُ إجابة على السؤال (القاعدة ٥٣٧).
ALTER TABLE "Moment" ADD COLUMN "bestAnswerId" TEXT;
CREATE UNIQUE INDEX "Moment_bestAnswerId_key" ON "Moment"("bestAnswerId");
ALTER TABLE "Moment" ADD CONSTRAINT "Moment_bestAnswerId_fkey" FOREIGN KEY ("bestAnswerId") REFERENCES "Comment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
