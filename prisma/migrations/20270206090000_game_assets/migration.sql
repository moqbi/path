-- تصميمُ كلّ لعبة من اللوحة (القاعدة ٥٥٩): صورةُ الطاولة وأحجارُ كلّ لون وظهرُ الورق.
CREATE TABLE "GameAsset" (
    "kind" "GameKind" NOT NULL,
    "slot" TEXT NOT NULL,
    "mediaId" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GameAsset_pkey" PRIMARY KEY ("kind","slot")
);

CREATE UNIQUE INDEX "GameAsset_mediaId_key" ON "GameAsset"("mediaId");

ALTER TABLE "GameAsset" ADD CONSTRAINT "GameAsset_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "Media"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ألوانُ اللاعبين ولونُ اللمسة لكلّ لعبة (القاعدة ٥٦٠).
ALTER TABLE "GameSetting" ADD COLUMN "colors" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "GameSetting" ADD COLUMN "accent" TEXT;
