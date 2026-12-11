-- قاموسُ «إنسان حيوان جماد» (القاعدة ٥٤٩).
CREATE TABLE "GameWord" (
    "id" TEXT NOT NULL,
    "word" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "valid" BOOLEAN NOT NULL,
    "source" TEXT NOT NULL,
    "hits" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "GameWord_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "GameWord_word_category_key" ON "GameWord"("word", "category");
CREATE INDEX "GameWord_source_updatedAt_idx" ON "GameWord"("source", "updatedAt");
