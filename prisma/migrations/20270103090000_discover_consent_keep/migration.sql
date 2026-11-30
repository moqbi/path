-- الموافقاتُ تبقى سنةً بعد حذف الحساب (القاعدة ٥٠٦).
ALTER TABLE "DiscoverConsent" ALTER COLUMN "userId" DROP NOT NULL;
ALTER TABLE "DiscoverConsent" ADD COLUMN "memberNo" INTEGER;
ALTER TABLE "DiscoverConsent" ADD COLUMN "orphanedAt" TIMESTAMP(3);
ALTER TABLE "DiscoverConsent" DROP CONSTRAINT "DiscoverConsent_userId_fkey";
ALTER TABLE "DiscoverConsent" ADD CONSTRAINT "DiscoverConsent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

UPDATE "DiscoverConsent" c SET "memberNo" = u."memberNo" FROM "User" u WHERE u.id = c."userId";

-- رقمُ العضويّة يُكتب مع كلّ صفّ، وختمُ الحذف حين يُفرَّغ صاحبُه — في القاعدة لا في كلّ بابٍ يكتب أو يحذف.
CREATE OR REPLACE FUNCTION discover_consent_keep() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW."memberNo" IS NULL AND NEW."userId" IS NOT NULL THEN
    SELECT "memberNo" INTO NEW."memberNo" FROM "User" WHERE id = NEW."userId";
  END IF;
  IF TG_OP = 'UPDATE' AND NEW."userId" IS NULL AND OLD."userId" IS NOT NULL THEN
    NEW."orphanedAt" := now();
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER discover_consent_keep
  BEFORE INSERT OR UPDATE ON "DiscoverConsent"
  FOR EACH ROW EXECUTE FUNCTION discover_consent_keep();

CREATE INDEX "DiscoverConsent_orphanedAt_idx" ON "DiscoverConsent"("orphanedAt");

ALTER TABLE "User" ADD COLUMN "discoverLift" INTEGER NOT NULL DEFAULT 0;
