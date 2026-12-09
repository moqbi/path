-- الألعاب داخل اللحظة (القاعدة ٥٤١)، والمقطعُ بين صور اللحظة (القاعدة ٥٤٢).
-- CreateEnum
CREATE TYPE "GameKind" AS ENUM ('XO');

-- CreateEnum
CREATE TYPE "GameAccess" AS ENUM ('OFF', 'STAFF', 'TESTERS', 'ALL');

-- CreateEnum
CREATE TYPE "GameStatus" AS ENUM ('WAITING', 'PLAYING', 'DONE');

-- AlterEnum
ALTER TYPE "MomentKind" ADD VALUE 'GAME';

-- AlterTable
ALTER TABLE "MomentPhoto" ADD COLUMN     "videoId" TEXT;

-- CreateTable
CREATE TABLE "GameSetting" (
    "kind" "GameKind" NOT NULL,
    "access" "GameAccess" NOT NULL DEFAULT 'OFF',
    "testers" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GameSetting_pkey" PRIMARY KEY ("kind")
);

-- CreateTable
CREATE TABLE "Game" (
    "id" TEXT NOT NULL,
    "momentId" TEXT NOT NULL,
    "kind" "GameKind" NOT NULL,
    "hostId" TEXT NOT NULL,
    "guestId" TEXT,
    "board" TEXT NOT NULL DEFAULT '.........',
    "turnId" TEXT,
    "status" "GameStatus" NOT NULL DEFAULT 'WAITING',
    "winnerId" TEXT,
    "winLine" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "starterId" TEXT,
    "round" INTEGER NOT NULL DEFAULT 1,
    "hostWins" INTEGER NOT NULL DEFAULT 0,
    "guestWins" INTEGER NOT NULL DEFAULT 0,
    "draws" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Game_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Game_momentId_key" ON "Game"("momentId");

-- CreateIndex
CREATE INDEX "Game_hostId_idx" ON "Game"("hostId");

-- CreateIndex
CREATE INDEX "Game_guestId_idx" ON "Game"("guestId");

-- CreateIndex
CREATE UNIQUE INDEX "MomentPhoto_videoId_key" ON "MomentPhoto"("videoId");

-- AddForeignKey
ALTER TABLE "MomentPhoto" ADD CONSTRAINT "MomentPhoto_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "Media"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Game" ADD CONSTRAINT "Game_momentId_fkey" FOREIGN KEY ("momentId") REFERENCES "Moment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Game" ADD CONSTRAINT "Game_hostId_fkey" FOREIGN KEY ("hostId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Game" ADD CONSTRAINT "Game_guestId_fkey" FOREIGN KEY ("guestId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

