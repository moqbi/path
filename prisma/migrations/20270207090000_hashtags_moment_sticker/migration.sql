-- الوسومُ في اللحظة (القاعدة ٥٦٦) وملصقُ اللحظة (القاعدة ٥٦٧) — إضافاتٌ لا تمسّ صفّاً قائماً.
ALTER TABLE "Moment" ADD COLUMN "hashtags" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Moment" ADD COLUMN "stickerId" TEXT;
ALTER TABLE "Moment" ADD CONSTRAINT "Moment_stickerId_fkey" FOREIGN KEY ("stickerId") REFERENCES "Sticker"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Moment_hashtags_idx" ON "Moment" USING GIN ("hashtags");

-- ما نُشر قبلها: الحروفُ نفسُها في `HASHTAG_CHARS` (packages/shared/src/hashtags.ts)، والطيُّ نفسُه.
UPDATE "Moment" m SET "hashtags" = sub.tags
FROM (
  SELECT id, ARRAY(
    SELECT t FROM (
      SELECT DISTINCT ON (t) t, ord FROM (
        SELECT translate(lower(x[1]), 'أإآةىـ', 'اااهي') AS t, ord
        FROM regexp_matches(text, '#([0-9A-Za-z_ء-ي٠-٩ٮ-ۓ]{1,30})', 'g') WITH ORDINALITY AS r(x, ord)
      ) raw
      WHERE length(t) >= 2 AND t !~ '^[0-9٠-٩_]+$'
      ORDER BY t, ord
    ) d ORDER BY ord LIMIT 10
  ) AS tags
  FROM "Moment" WHERE text LIKE '%#%'
) sub
WHERE m.id = sub.id;
