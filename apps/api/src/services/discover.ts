import { randomBytes } from "node:crypto";
import { prisma, Prisma } from "@athar/db";
import { badRequest } from "../lib/errors";
import { blockedWith, circleIds } from "./visibility";

/**
 * أبوابُ الإضافة التي لا تمرّ بالرابط (القاعدة ٢٨٠): البحثُ بالمعرّف أو الاسم
 * الكامل، والإضافةُ وجهاً لوجه. كلاهما يُري **بطاقةً** — صورةً واسماً ورقم عضوية
 * (القاعدة ٢٠) — والإضافةُ بعدها طلبٌ يقبله صاحبُه أو يدعه: الحارسُ القبول.
 */
const CARD = {
  id: true,
  memberNo: true,
  name: true,
  handle: true,
  isOpen: true,
  isPlus: true,
  avatarMediaId: true,
  frame: { select: { id: true, name: true, kind: true, spec: true, mediaId: true, frameHole: true, fit: true, priceCoins: true, plusOnly: true } },
  charm: { select: { id: true, name: true, kind: true, spec: true, mediaId: true, fit: true, priceCoins: true, plusOnly: true, exclusiveTag: { select: { name: true, bg: true, fg: true } } } },
  tag: { select: { name: true, bg: true, fg: true } },
} as const;

/**
 * ما تختلف كتابتُه حرفٌ واحد: «أ» و«إ» و«آ» و«ٱ» ألف، والتاءُ المربوطة هاء، و«ى» والياءُ
 * الفارسيّة ياء، والكافُ الفارسيّة كاف — ويُنزع التشكيلُ والتطويلُ وعلاماتُ الاتجاه الخفيّة
 * (يكتبها بعضُ الكيبوردات في الاسم العربيّ فلا يطابق ما يُكتب في البحث)، و«عبد الله»
 * و«عبدالله» واحد. وفراغاتٌ كثيرة فراغٌ واحد.
 */
function fold(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/[\u064B-\u065F\u0670\u0640\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/[ىی]/g, "ي")
    .replace(/ک/g, "ك")
    .replace(/\s+/g, " ")
    .replace(/عبد /g, "عبد")
    .trim()
    .toLowerCase();
}

/** الطيُّ نفسُه في SQL — فالمطابقةُ في القاعدة لا في مرشّحين بكلمةٍ قد يقطعها تشكيل. */
const FOLDED_NAME = Prisma.sql`lower(btrim(replace(regexp_replace(translate(
  regexp_replace(normalize(name, NFKC), '[\u064B-\u065F\u0670\u0640\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]', '', 'g'),
  'أإآٱةىیک', 'ااااهييك'), '\\s+', ' ', 'g'), 'عبد ', 'عبد')))`;

/** يُرفق بكلّ بطاقةٍ علاقتَها بالسائل: صديق، أو طلبٌ منه، أو طلبٌ إليه. */
async function withRelation<T extends { id: string }>(userId: string, people: T[]) {
  if (people.length === 0) return [];
  const ids = people.map((p) => p.id);
  const [friends, pending] = await Promise.all([
    circleIds(userId),
    prisma.friendship.findMany({
      where: {
        status: "PENDING",
        OR: [
          { requesterId: userId, addresseeId: { in: ids } },
          { addresseeId: userId, requesterId: { in: ids } },
        ],
      },
      select: { requesterId: true, addresseeId: true },
    }),
  ]);
  const circle = new Set(friends);
  return people.map((person) => {
    const row = pending.find((p) => p.requesterId === person.id || p.addresseeId === person.id);
    const relation = circle.has(person.id)
      ? ("friend" as const)
      : row?.requesterId === userId
        ? ("sent" as const)
        : row
          ? ("incoming" as const)
          : ("none" as const);
    return { ...person, relation };
  });
}

/**
 * البحثُ **بالمطابقة التامّة وحدها** — بقرار المالك: المعرّفُ كاملاً (بـ@ أو بلاها)،
 * أو الاسمُ الكاملُ كما كتبه صاحبُه — **كلمةً واحدةً كان أو أكثر** (القاعدة ٣٣٨، بقرار المالك:
 * بعضُ الناس اسمُهم كلمةٌ واحدة). لا تضمينَ ولا «يبدأ بـ»: «محمد» تجد من اسمُه «محمد» تماماً
 * لا «محمد العتيبي»، فلا قائمةَ تُتصفَّح (القاعدة ٢)، وعشرةٌ على الأكثر.
 */
export async function findPeople(userId: string, raw: string) {
  const q = raw.trim();
  if (q.length < 2) throw badRequest("اكتب المعرّف أو الاسم كاملاً");
  const blocked = new Set(await blockedWith(userId));

  const handle = q.replace(/^@/, "").toLowerCase();
  const byHandle = /^[a-z0-9._]{2,30}$/.test(handle)
    ? await prisma.user.findMany({
        where: { handle: { equals: handle, mode: "insensitive" } },
        select: CARD,
        take: 1,
      })
    : [];

  const folded = fold(q);
  let byName: typeof byHandle = [];
  if (folded.length >= 2) {
    /*
      المطابقةُ التامّةُ بعد الطيّ **في القاعدة**: كانت المرشّحون بأطول كلمةٍ (`contains`)
      ثمّ المطابقةُ هنا — فاسمٌ عربيٌّ فيه تشكيلٌ أو تطويلٌ أو علامةُ اتجاهٍ خفيّة داخل
      تلك الكلمة لا يصير مرشّحاً أصلاً، واللاتينيُّ لا يحمل شيئاً من ذلك فيُوجد.
    */
    const ids = await prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM "User" WHERE ${FOLDED_NAME} = ${folded} LIMIT 10
    `;
    byName = ids.length
      ? await prisma.user.findMany({ where: { id: { in: ids.map((row) => row.id) } }, select: CARD })
      : [];
  }

  const seen = new Set<string>();
  const people = [...byHandle, ...byName].filter((person) => {
    if (person.id === userId || blocked.has(person.id) || seen.has(person.id)) return false;
    seen.add(person.id);
    return true;
  });
  return withRelation(userId, people);
}

// ───────────────────────────── جهات الاتصال ─────────────────────────────

/** ألفُ عنوانٍ في الطلب، وثلاثُ مزامناتٍ في اليوم (الحدُّ في المسار). */
export const CONTACT_BATCH = 1000;

/**
 * المطابقةُ بجهات الاتصال (القاعدة ٥٣٤) — **بقرار المالك**: الجوّالُ يرسل تجزئةَ SHA-256
 * لعناوين البريد في جهاته (مطويّةً: بلا فراغٍ وبحروفٍ صغيرة)، والقاعدةُ تحسب التجزئةَ
 * نفسَها لبريد كلّ حسابٍ **مؤكَّد البريد ومفعِّلٍ «يجدني من جهات اتصاله»** وتقارن. لا يُحفظ
 * ممّا أُرسل شيء — ما لم يطابق يُرمى مع الطلب — ولا عمودَ تجزئةٍ يُضاف: يُحسب ساعةَ السؤال.
 * والتجزئةُ لا تُخفي البريدَ عن الخادم (يستطيع أن يجرّب)، لكنّها تُبقي العناوينَ خارجَ
 * السجلّات وما يمرّ بالطريق. والمحجوبُ في الاتجاهين والموقوفُ ونفسُك خارجها.
 */
export async function contactMatches(userId: string, hashes: string[]) {
  const wanted = [...new Set(hashes.map((h) => h.toLowerCase()))].slice(0, CONTACT_BATCH);
  if (wanted.length === 0) return [];
  const rows = await prisma.$queryRaw<{ id: string; hash: string }[]>`
    SELECT id, encode(sha256(convert_to(lower(btrim(email)), 'UTF8')), 'hex') AS hash
    FROM "User"
    WHERE "findByContacts" = true
      AND "emailVerifiedAt" IS NOT NULL
      AND email IS NOT NULL
      AND id <> ${userId}
      AND ("suspendedUntil" IS NULL OR "suspendedUntil" < now())
      AND encode(sha256(convert_to(lower(btrim(email)), 'UTF8')), 'hex') = ANY(${wanted})
    LIMIT 300
  `;
  const blocked = new Set(await blockedWith(userId));
  const kept = rows.filter((row) => !blocked.has(row.id));
  if (kept.length === 0) return [];
  const hashOf = new Map(kept.map((row) => [row.id, row.hash]));
  const people = await prisma.user.findMany({ where: { id: { in: [...hashOf.keys()] } }, select: CARD });
  const related = await withRelation(userId, people);
  return related.map((person) => ({ ...person, hash: hashOf.get(person.id)! }));
}

// ───────────────────────────── وجهاً لوجه ─────────────────────────────

/**
 * الإضافةُ وجهاً لوجه — بقرار المالك: من فتح «من حولك» في اللحظة نفسها وعلى
 * مئةٍ وخمسين متراً يرى الآخر. **في الذاكرة لا في القاعدة**: موضعٌ يعيش
 * دقيقةً لا يستحقّ صفّاً، ولا يبقى منه شيءٌ بعد أن تُغلق الشاشة. والموضعُ لا
 * يُرسل إلى أحد — يُعرض الاسمُ والصورةُ وحدهما — ولا يرى أحدٌ أحداً لم يفتح
 * الشاشةَ هو أيضاً. والأقربُ أوّلاً.
 *
 * **والفتحُ ينبّه من حولك ممّن فعّل «من حولك» في تنبيهاته** (القاعدة ٢٨٢) — بقرار
 * المالك، صديقاً كان أو غريباً: التنبيهُ بلا اسمٍ ولا مكان، وضغطُه يفتح الرادار
 * فيرى كلٌّ صاحبَه. ومن نبّه أحداً يبقى ظاهراً عشر دقائق (`STICKY_MS`) — من فتح
 * التنبيهَ بعد دقيقةٍ يجده وإن أغلق الشاشة.
 */
const NEAR_METERS = 1000;
const ALIVE_MS = 45_000;
const STICKY_MS = 10 * 60_000;
const beacons = new Map<string, { lat: number; lng: number; at: number; until: number }>();

/**
 * آخرُ موضعٍ معروف لمن فعّل التنبيه — من كلّ عودةٍ إلى التطبيق (`/v1/places/spot`)
 * ومن فتحه (`/v1/places/check-in`) ومن الرادار (القاعدة ٤٦٠). ثلاثُ ساعاتٍ ثمّ يُنسى
 * — كانت ساعةً، ففاتت من فتح التطبيقَ قبلها وجوّالُه في جيبه — وفي الذاكرة وحدها:
 * من لم يفعّله لا يُحفظ له موضعٌ أصلاً.
 */
const SPOT_MS = 3 * 60 * 60_000;
const spots = new Map<string, { lat: number; lng: number; at: number }>();
/**
 * تنبيهٌ واحدٌ في عشرين دقيقة لكلّ مستلم، وإرسالٌ واحدٌ في عشر دقائق لكلّ فاتح
 * (القاعدة ٤٦٠) — كانا ساعةً ونصفَ ساعة، فمن جرّبها مرّتين لم يصله شيءٌ في الثانية.
 * ومن لم يصله التنبيهُ فعلاً (هادئ، بلا جهاز، خطأ) لا يُحسب عليه.
 */
const RECEIVE_MS = 20 * 60_000;
const SEND_MS = 10 * 60_000;
const received = new Map<string, number>();
const sent = new Map<string, number>();

function meters(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

function sweep(now: number) {
  for (const [id, b] of beacons) if (now - b.at > ALIVE_MS && now > b.until) beacons.delete(id);
  for (const [id, s] of spots) if (now - s.at > SPOT_MS) spots.delete(id);
  for (const [id, at] of received) if (now - at > RECEIVE_MS) received.delete(id);
  for (const [id, at] of sent) if (now - at > SEND_MS) sent.delete(id);
}

/**
 * أوّلُ فتحٍ لـ«من حولك» يفعّل تنبيهَها (القاعدة ٣٠٩): من سمح بالبلوتوث أو الموقع
 * ليرى من حوله يريد أن يُرى ويُنبَّه. ومرّةً واحدة — من أطفأه بعدها لا يُعاد عليه.
 * ويردّ `true` حين فعّله الآن، فيُعيد الجوّالُ قراءةَ إعداداته.
 */
export async function autoNotify(userId: string): Promise<boolean> {
  try {
    const { count } = await prisma.user.updateMany({
      where: { id: userId, nearbyDecidedAt: null },
      data: { notifyNearby: true, nearbyDecidedAt: new Date() },
    });
    return count > 0;
  } catch {
    return false;
  }
}

/** يحفظ موضعَ من فعّل التنبيه، ويمحوه لمن أطفأه. والفشلُ يُبتلع: خبرٌ زائد. */
export async function rememberSpot(userId: string, spot: { lat: number; lng: number }) {
  try {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { notifyNearby: true } });
    if (user?.notifyNearby) spots.set(userId, { ...spot, at: Date.now() });
    else spots.delete(userId);
  } catch {
    // الموضعُ زينةٌ للتنبيه لا شرطٌ لفتح التطبيق.
  }
}

/** من فعّل التنبيه وقريبٌ الآن ولم يُنبَّه في الساعة — ثمّ يُنبَّهون. */
async function ringAround(userId: string, spot: { lat: number; lng: number }, blocked: Set<string>) {
  const now = Date.now();
  if (now - (sent.get(userId) ?? 0) < SEND_MS) return 0;
  const near = [...spots.entries()]
    .filter(
      ([id, s]) =>
        id !== userId &&
        !blocked.has(id) &&
        !beacons.has(id) &&
        now - (received.get(id) ?? 0) >= RECEIVE_MS &&
        meters(spot, s) <= NEAR_METERS,
    )
    .map(([id]) => id);
  if (near.length === 0) return 0;

  // الحقلُ يُقرأ من الصفّ ساعةَ الإرسال: من أطفأه بعد آخر فتحٍ لا يُنبَّه.
  const still = await prisma.user.findMany({
    where: {
      id: { in: near },
      notifyNearby: true,
      OR: [{ suspendedUntil: null }, { suspendedUntil: { lt: new Date(now) } }],
    },
    select: { id: true },
  });
  if (still.length === 0) return 0;

  sent.set(userId, now);
  const { push } = await import("./push");
  for (const { id } of still) {
    received.set(id, now);
    void push({
      userId: id,
      kind: "NEARBY",
      title: "فيه أحد قريب منك",
      body: "فاتح «من حولك» الحين — افتحها وشوف مين",
      path: "/nearby",
      urgent: true,
    }).then((outcome) => {
      // سطرٌ لكلّ تنبيه: «ما وصلني» يُجاب عنه من السجلّ (كجرس الصباح — القاعدة ٣٣٩).
      console.log(`[من حولك] ${userId} ← ${id}: ${outcome}`);
      if (outcome !== "sent") received.delete(id);
    });
  }
  return still.length;
}

export async function nearby(userId: string, spot: { lat: number; lng: number }) {
  const now = Date.now();
  sweep(now);
  const kept = beacons.get(userId)?.until ?? 0;
  beacons.set(userId, { ...spot, at: now, until: kept });
  // قبل حفظ الموضع: هو يقرأ المفتاحَ الذي قد يُفعَّل الآن.
  const autoOn = await autoNotify(userId);
  void rememberSpot(userId, spot);

  const blocked = new Set(await blockedWith(userId));
  const rang = await ringAround(userId, spot, blocked);
  if (rang > 0) beacons.set(userId, { ...spot, at: now, until: now + STICKY_MS });

  const distance = new Map<string, number>();
  for (const [id, beacon] of beacons) {
    if (id === userId || blocked.has(id)) continue;
    const d = meters(spot, beacon);
    if (d <= NEAR_METERS) distance.set(id, d);
  }
  const city = await sameCity(userId, blocked, distance);
  if (distance.size === 0) return { people: [], rang, autoOn, ...city };

  const people = await prisma.user.findMany({
    where: { id: { in: [...distance.keys()] } },
    select: CARD,
  });
  // الأقربُ أوّلاً: من يجلس معك على الطاولة قبل من في آخر المقهى.
  people.sort((a, b) => (distance.get(a.id) ?? 0) - (distance.get(b.id) ?? 0));
  return { people: await withRelation(userId, people), rang, autoOn, ...city };
}

/** المدينةُ بلا دولتها: «دبي، الإمارات» و«دبي» مدينةٌ واحدة (القاعدة ٢٨٦). */
const baseCity = (value: string | null) => (value ?? "").split("،")[0]!.split(",")[0]!.trim();

/**
 * «من في مدينتك» (القاعدة ٥٣٣) — **بقرار المالك**: من فعّل «يلقاني أهل مدينتي» في خصوصيّته
 * ومدينتُه المكتشفة من موضع جهازه (`lastCity` — القاعدة ١٥٦) مدينتُك. **ولمن فعّله هو أيضاً**:
 * من لا يُظهر نفسه لا يتصفّح غيره. بلا موضعٍ ولا مسافة — المدينةُ وحدها تُقال — والحظرُ
 * والموقوفُ ونفسُك ومن ظهر في القريب خارجها، والأحدثُ ظهوراً أوّلاً، خمسون على الأكثر.
 */
async function sameCity(userId: string, blocked: Set<string>, near: Map<string, number>) {
  const me = await prisma.user.findUnique({ where: { id: userId }, select: { findByCity: true, lastCity: true } });
  const city = baseCity(me?.lastCity ?? null);
  if (!me?.findByCity || !city) return { city: city || null, cityOn: Boolean(me?.findByCity), cityPeople: [] };
  const rows = await prisma.user.findMany({
    where: {
      findByCity: true,
      id: { notIn: [userId, ...blocked, ...near.keys()] },
      OR: [{ lastCity: city }, { lastCity: { startsWith: `${city}،` } }, { lastCity: { startsWith: `${city},` } }],
      AND: [{ OR: [{ suspendedUntil: null }, { suspendedUntil: { lt: new Date() } }] }],
    },
    orderBy: { lastSeenAt: { sort: "desc", nulls: "last" } },
    take: 50,
    select: CARD,
  });
  return { city, cityOn: true, cityPeople: await withRelation(userId, rows) };
}

/**
 * الخروجُ من الشاشة يُطفئ المنارة في الحال — لا تنتظر انقضاءها — إلا لمن نبّه
 * أحداً: يبقى ظاهراً حتى تنقضي دقائقُه العشر.
 */
export function leaveNearby(userId: string) {
  const beacon = beacons.get(userId);
  if (beacon && beacon.until > Date.now()) return;
  beacons.delete(userId);
}

// ───────────────────────────── بالبلوتوث ─────────────────────────────

/**
 * «من حولك» بالبلوتوث (القاعدة ٢٨٢): الجهازُ لا يبثّ معرّفَ صاحبه بل **رمزاً
 * عشوائياً قصيرَ العمر** يصدره الخادم ويعرف صاحبَه — فلا يتتبّع غريبٌ جهازاً
 * بثابتٍ يلتقطه من الهواء. والجهازُ الآخر يرسل ما التقطه بقوّة إشارته، فيردّ
 * الخادمُ البطاقاتِ بشروطها (الحظرُ ونفسُك خارجها) والأقوى إشارةً أوّلاً.
 * وكلُّه في الذاكرة كالمنارة: رمزٌ يعيش عشر دقائق لا يستحقّ صفّاً.
 */
const TOKEN_MS = 10 * 60_000;
const tokens = new Map<string, { userId: string; until: number }>();
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function beaconToken(userId: string): { token: string; ttl: number } {
  const now = Date.now();
  for (const [t, v] of tokens) if (v.until < now) tokens.delete(t);
  let token = "";
  do {
    token = [...randomBytes(8)].map((b) => ALPHABET[b % ALPHABET.length]).join("");
  } while (tokens.has(token));
  tokens.set(token, { userId, until: now + TOKEN_MS });
  return { token, ttl: TOKEN_MS };
}

/** قوّةُ الإشارة درجاتٌ تُقرأ لا أمتار — الإشارةُ ترجف ولا تُعطي مسافةً تُكتب رقماً. */
function nearness(rssi: number): "very" | "near" | "far" {
  if (rssi >= -60) return "very";
  if (rssi >= -75) return "near";
  return "far";
}

export async function beaconSeen(userId: string, seen: { token: string; rssi: number }[]) {
  const now = Date.now();
  const best = new Map<string, number>();
  for (const { token, rssi } of seen) {
    const owner = tokens.get(token.toUpperCase());
    if (!owner || owner.until < now || owner.userId === userId) continue;
    best.set(owner.userId, Math.max(best.get(owner.userId) ?? -999, rssi));
  }
  if (best.size === 0) return [];
  const blocked = new Set(await blockedWith(userId));
  const ids = [...best.keys()].filter((id) => !blocked.has(id));
  if (ids.length === 0) return [];
  const people = await prisma.user.findMany({ where: { id: { in: ids } }, select: CARD });
  people.sort((a, b) => (best.get(b.id) ?? -999) - (best.get(a.id) ?? -999));
  const rows = await withRelation(userId, people);
  return rows.map((row) => ({ ...row, near: nearness(best.get(row.id) ?? -999) }));
}
