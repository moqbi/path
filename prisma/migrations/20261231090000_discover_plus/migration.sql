-- «اكتشف العالم» لمشتركي آثار+ (القاعدة ٥٠٢): رسالةُ تعارف، وحساباتٌ محفوظة.
ALTER TABLE "Friendship" ADD COLUMN "note" TEXT;

CREATE TABLE "DiscoverSave" (
    "userId" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DiscoverSave_pkey" PRIMARY KEY ("userId","targetId")
);
CREATE INDEX "DiscoverSave_targetId_idx" ON "DiscoverSave"("targetId");
ALTER TABLE "DiscoverSave" ADD CONSTRAINT "DiscoverSave_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DiscoverSave" ADD CONSTRAINT "DiscoverSave_targetId_fkey" FOREIGN KEY ("targetId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
