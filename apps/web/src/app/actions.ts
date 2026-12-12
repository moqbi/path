"use server";

import { revalidatePath } from "next/cache";
import { mailReply, tellSupport } from "@/lib/support-mail";
import { readTicketFiles, saveTicketFiles } from "@/lib/ticket-files";
import { BETA_DEVICES, CONTACT_REASONS, TOPIC_LABEL, type ContactReason } from "@/lib/topics";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { createSession, currentUser, destroySession, hashPassword, requirePanel, verifyPassword } from "@/lib/auth";
import { HEX_COLOR, PALETTE_KEYS, paletteSpec, parsePalette } from "@/lib/theme";
import { dropMedia, migrateToCloud, storeClip, storeModerated, storeSiteShot, storeSticker, storeUpload } from "@/lib/media";
import { cloudReady, deleteObjects, probeBucket } from "@/lib/storage";
import { forgetWords } from "@/lib/moderation";
import { clear, clientIp, hit, TOO_MANY } from "@/lib/rate-limit";
import { SUSPEND_HOURS } from "@/lib/suspend";
import { DISCLOSURE_PURPOSES } from "@/lib/disclosure";
import { isPlusDays, PLUS_LABEL } from "@/lib/plus";
import { SITE_TEXT, type SiteKey } from "@/lib/site";
import { DISCOVER_CONSENT_VERSION, ageOn, parseBirth, SITE_URL, hasSite, formatFit, ALL_COUNTRIES, BOOK_SKIN_FIELDS, bookSkinOf, bookSpec, COUNTRIES, hallFlatFrom, hallSkinOf, isGameSlot, GAME_HEX, GAME_MUSIC_BYTES } from "@athar/shared";
import { BLOG_CATEGORY_MAX, BLOG_EXCERPT_MAX, BLOG_TITLE_MAX, blockImages, blocksSchema, slugify, type Block } from "@/lib/blog-blocks";

/*
  إجراءات اللوحة، منقولةٌ كما هي من `src/app/actions.ts` في الويب الحالي:
  الوسوم والحسابات والمتجر والصلاحيات والملفات والدعم وتغيير البريد —
  ومعها ما تحتاجه اللوحة وحدها من الدخول. وما بقي هناك من إجراءات
  التطبيق (اللحظات والدائرة والمحادثات) لا مكان له هنا: اللوحة لا تنشر
  لحظة.

  والويب الحالي يبقى يعمل حتى Sprint 10، فالنسختان تتعايشان على قاعدةٍ
  واحدة — لا مخطّطَ ثانٍ ولا هجرةَ ثانية.
*/

// ───────────────────────────── الدخول والخروج ─────────────────────────────

const credentials = z.object({
  email: z.string().trim().toLowerCase().email("بريد غير صالح"),
  password: z.string().min(1, "اكتب كلمة المرور"),
});

/** دخول اللوحة. الجلسة نفسها والكوكي نفسه — لا باب ثانٍ للمشرف. */
export async function signIn(
  _previous: { error?: string } | null,
  formData: FormData,
): Promise<{ error?: string }> {
  const parsed = credentials.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "بيانات غير صالحة" };
  }

  // عشرُ محاولاتٍ لكل عنوان وخمسٌ لكل بريد في ربع ساعة: الثانيةُ تحرس
  // حسابَ المالك ممّن يبدّل عنوانه، والأولى تحرس الكلَّ ممّن يبدّل البريد.
  const ip = await clientIp();
  const byMail = `login:mail:${parsed.data.email}`;
  if (!hit(`login:ip:${ip}`, 10, 15 * 60_000) || !hit(byMail, 5, 15 * 60_000)) {
    return { error: TOO_MANY };
  }

  const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
  // رسالة واحدة للحالتين حتى لا يكشف النموذج أي البُرد مسجَّلة.
  // ومن دخل بمزوّدٍ ولا كلمةَ له يفتحها من زرّ «لوحة التحكم» في إعدادات التطبيق (القاعدة ٤٩٣).
  const ok = await checkPassword(parsed.data.password, user?.passwordHash ?? null);
  if (!user || !ok) return { error: "البريد أو كلمة المرور غير صحيحة" };

  clear(byMail);
  await createSession(user.id, user.passwordHash);
  // الكلمةُ وحدها لا تفتح اللوحة (القاعدة ٤٩٣): من له صلاحيةٌ يمرّ بالتحقّق الثنائيّ.
  redirect("/login/verify");
}

export async function signOut(): Promise<void> {
  // الخروجُ يُنهي وثوقَ الجوّال أيضاً، وإلّا فتحه زرُّ التطبيق بلا رمز.
  const me = await currentUser();
  if (me) await prisma.user.update({ where: { id: me.id }, data: { panelDevice: null, panelUntil: null } });
  await destroySession();
  redirect("/login");
}

/** يقرأ صورةً وصلت في `FormData` — ملفاً لا نصّاً، فالوسيط له سقف. */
function picture(formData: FormData): { file: File; width: number; height: number } {
  const file = formData.get("image");
  if (!(file instanceof File) || file.size === 0) throw new Error("ما وصلت الصورة");
  return {
    file,
    width: Number(formData.get("width") ?? 0),
    height: Number(formData.get("height") ?? 0),
  };
}

// ───────────────────────────── لوحة المشرف ─────────────────────────────

/**
 * كل إجراء مشرف يتحقق من الصلاحية بنفسه — إخفاء الرابط ليس حماية.
 *
 * المالك (`role = ADMIN`) يملك كل شيء. وغيره يُمنح مدىً: «المتجر» يفتح
 * أصناف المتجر وتصنيفاته وحدها، و«اللوحة» يفتحها كاملةً — عدا منح
 * الصلاحيات نفسها، فتلك للمالك وحده وإلا منح المشرفُ نفسَه ما شاء.
 */
async function requireAdmin(area: "store" | "reports" | "panel" = "panel") {
  const user = await requirePanel();
  const row = await prisma.user.findUnique({
    where: { id: user.id },
    select: { role: true, adminScope: true },
  });
  if (!row) throw new Error("هذه الصفحة للمشرفين");
  const allowed =
    row.role === "ADMIN" ||
    row.adminScope === "ALL" ||
    (area === "store" && row.adminScope === "STORE") ||
    // «البلاغات» يتابع البلاغاتِ ورسائلَ الدعم ويردّ عليها — لا غير.
    (area === "reports" && row.adminScope === "REPORTS");
  if (!allowed) throw new Error("هذه الصفحة للمشرفين");
  return user;
}

/** منح الصلاحيات وسحبها: للمالك وحده. */
async function requireOwner() {
  const user = await requirePanel();
  const row = await prisma.user.findUnique({
    where: { id: user.id },
    select: { role: true },
  });
  if (row?.role !== "ADMIN") throw new Error("هذا للمالك وحده");
  return user;
}

/**
 * كلمةُ المرور بوقتٍ واحد وُجد الحسابُ أو لم يوجد: scrypt يأخذ عشرات
 * المللي، فردٌّ فوريّ لبريدٍ غير مسجَّل كان يقول بساعته ما تخفيه رسالتُه.
 */
const DUMMY_HASH = `${"0".repeat(32)}:${"0".repeat(128)}`;
async function checkPassword(password: string, stored: string | null): Promise<boolean> {
  const ok = await verifyPassword(password, stored ?? DUMMY_HASH);
  return Boolean(stored) && ok;
}

/** يقرأ ألوان الثيم من النموذج، ويردّ `null` إن لم تُطلب أو نقصت. */
function readPalette(formData: FormData): string | null {
  if (formData.get("hasPalette") !== "on") return null;
  const out: Record<string, string> = {};
  for (const key of PALETTE_KEYS) {
    const value = String(formData.get(`palette.${key}`) ?? "").trim();
    if (!HEX_COLOR.test(value)) return null;
    out[key] = value.toLowerCase();
  }
  // حبرُ الأرضية اختياريّ: «تلقائيّ» يتركه للتباين (`groundInkOf`).
  if (formData.get("palette.groundAuto") !== "on") {
    const ground = String(formData.get("palette.groundInk") ?? "").trim();
    if (HEX_COLOR.test(ground)) out.groundInk = ground.toLowerCase();
  }
  return JSON.stringify(out);
}

/** ثوبُ القاعة من نموذجه (القاعدة ٣٤٨) — لصنف «المعرض» وحده، وما سواه بلا ثوب. */
function readHall(formData: FormData, kind: string): string | null {
  return kind === "GALLERY" ? hallFlatFrom((key) => (formData.get(key) as string | null) ?? null) : null;
}

/** ثوبُ غلاف الكتاب من نموذجه (القاعدة ٤٠٥) — لصنف «غلاف كتاب» وحده. */
function readBook(formData: FormData, kind: string): string | null {
  if (kind !== "BOOK") return null;
  const get = (key: string) => String(formData.get(`book.${key}`) ?? "").trim();
  const raw = Object.fromEntries([...BOOK_SKIN_FIELDS.map((field) => [field.key, get(field.key)]), ["pattern", get("pattern")]]);
  return JSON.stringify(bookSkinOf(raw));
}

/** الثيمُ بألوانٍ يُرسم من ألوانه، فلا يُضبط التدرّجُ بيدٍ ثانيةً (`paletteSpec`). */
function specFor(kind: string, palette: string | null, spec: string, hall?: string | null, book?: string | null): string {
  if (kind === "BOOK" && book) return bookSpec(bookSkinOf(book));
  // وثوبُ القاعة يُرسم في المتجر من جداره وأرضيّته وإطاره: الصورةُ المصغّرةُ تُشبهه.
  if (kind === "GALLERY" && hall) {
    const skin = hallSkinOf(hall);
    return `linear-gradient(180deg, ${skin.ceiling} 0 14%, ${skin.wall} 14% 70%, ${skin.photo.frame} 70% 74%, ${skin.floor} 74%)`;
  }
  const colors = kind === "THEME" ? parsePalette(palette) : null;
  return colors ? paletteSpec(colors) : spec;
}

/** رسمُ صنفٍ بلا صورةٍ ولا ألوان: تدرّجُ العلامة. */
const DEFAULT_SPEC = "linear-gradient(135deg,#f6b93b,#ff7a5a)";

/** نتيجة نموذج في اللوحة: رسالة تُعرض في الشاشة بدل استثناء يكسرها. */
export type AdminResult = { ok?: string; error?: string } | null;

const storeItemInput = z.object({
  kind: z.enum(["FRAME", "BACKGROUND", "THEME", "CHARM", "BUNDLE", "GALLERY", "BOOK"]),
  name: z.string().trim().min(1, "اكتب الاسم").max(40),
  priceCoins: z.coerce.number().int().min(0).max(1_000_000),
  /** التدرّجُ حقلٌ مخفيّ (القاعدة ٤٨٣) — وغيابُه يُبقي ما كان، أو يرسم تدرّجَ العلامة لجديد. */
  spec: z.string().trim().max(1000).optional(),
  plusOnly: z.coerce.boolean(),
  earnedAfterDays: z.coerce.number().int().min(0).max(3650).optional(),
  /** التصنيفُ ذهب من النموذج (القاعدة ٤٨٣): غيابُه لا يمسّ ما كان على الصنف. */
  categoryId: z.string().trim().optional(),
  limited: z.coerce.boolean(),
  hidden: z.coerce.boolean(),
  sortOrder: z.coerce.number().int().min(0).max(9999).optional(),
});

const categoryInput = z.object({
  name: z.string().trim().min(1, "اكتب اسم التصنيف").max(30),
  slug: z
    .string()
    .trim()
    .min(2, "اكتب معرّفاً إنجليزياً")
    .max(24)
    .regex(/^[a-z0-9-]+$/, "المعرّف حروف إنجليزية صغيرة وأرقام وشرطة"),
  sortOrder: z.coerce.number().int().min(0).max(999).optional(),
});

/**
 * بطاقةُ الإعلان (القاعدة ٢٦٧): العلامةُ تفعّلها والسطرُ يُكتب تحت اسم الصنف.
 * التفعيلُ يختم وقته مرّةً — إعادةُ الحفظ لا تُعيد البطاقة لمن رآها — والإطفاءُ يمسحه.
 */
function readPromo(formData: FormData, was: Date | null) {
  const on = formData.get("promo") === "on";
  const text = String(formData.get("promoText") ?? "").trim().slice(0, 140);
  return { promoAt: on ? (was ?? new Date()) : null, promoText: text || null };
}

/**
 * مجموعةُ الصنف من نموذجه نفسه — كانت نموذجاً ثانياً بزرٍّ صغير تحت الصورة، فمن
 * اختارها وضغط «احفظ» الكبير لم يحفظ شيئاً ورجع الصنفُ «بلا مجموعة». و`undefined`
 * حين لا حقلَ في النموذج فلا تُمسّ، و`null` لـ«بلا مجموعة». والمجموعةُ من نوعه أو
 * مختلطة (القاعدة ١٩٧) — وإلّا رُدّ.
 */
async function readCollection(formData: FormData, kind: string): Promise<{ id: string | null | undefined; error?: string }> {
  if (!formData.has("collectionId")) return { id: undefined };
  const raw = String(formData.get("collectionId") ?? "").trim();
  if (!raw) return { id: null };
  const row = await prisma.storeCollection.findUnique({ where: { id: raw }, select: { kind: true } });
  if (!row) return { id: undefined, error: "المجموعة غير موجودة" };
  const own = kind === "BACKGROUND" ? "THEME" : kind;
  if (row.kind && row.kind !== own) return { id: undefined, error: "هذه المجموعة لنوعٍ آخر" };
  return { id: raw };
}

export async function createStoreItem(_prev: AdminResult, formData: FormData): Promise<AdminResult> {
  await requireAdmin("store");

  const parsed = storeItemInput.safeParse({
    kind: formData.get("kind"),
    name: formData.get("name"),
    // الحقل الفارغ يعني صفراً لا `NaN` — وإلا انكسر الحفظ بلا سبب مفهوم.
    priceCoins: formData.get("priceCoins") || 0,
    spec: formData.get("spec"),
    plusOnly: formData.get("plusOnly") === "on",
    earnedAfterDays: formData.get("earnedAfterDays") || undefined,
    categoryId: formData.get("categoryId") || undefined,
    limited: formData.get("limited") === "on",
    hidden: formData.get("hidden") === "on",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "بيانات غير صالحة" };

  const { kind, name, priceCoins, spec, plusOnly, earnedAfterDays, categoryId, limited, hidden } =
    parsed.data;
  const palette = readPalette(formData);
  const hallSkin = readHall(formData, kind);
  const bookSkin = readBook(formData, kind);
  const collection = await readCollection(formData, kind);
  if (collection.error) return { error: collection.error };
  // الحصريُّ لوسم يُختار مع الإنشاء (القاعدة ٤٧٩): لو اختير بعده لالتقطه كنسُ الإعلان قبله.
  const exclusiveRaw = kind === "CHARM" ? String(formData.get("exclusiveTagId") ?? "") : "";
  const exclusive = exclusiveRaw
    ? await prisma.tag.findUnique({ where: { id: exclusiveRaw }, select: { id: true } })
    : null;
  if (exclusiveRaw && !exclusive) return { error: "الوسم غير موجود" };

  /*
    الأحدثُ أوّلاً — بقرار المالك: كان يأخذ آخرَ ترتيب فيظهر في آخر المتجر.
    يأخذ الصفرَ ويُزاح ما سواه درجةً، في معاملةٍ فلا يتصادم مضافان معاً.
  */
  await prisma.$transaction([
    prisma.storeItem.updateMany({ data: { sortOrder: { increment: 1 } } }),
    prisma.storeItem.create({
    data: {
      kind,
      name,
      // الأسعار تُدخَل بالريال وتُخزَّن بالهللات، فلا تدخل كسور عشرية القاعدة.
      priceCoins,
      spec: specFor(kind, palette, spec || DEFAULT_SPEC, hallSkin, bookSkin),
      plusOnly,
      earnedAfterDays: earnedAfterDays && earnedAfterDays > 0 ? earnedAfterDays : null,
      categoryId: categoryId || null,
      limited,
      hidden,
      palette,
      hallSkin,
      bookSkin,
      ...(exclusive
        ? { exclusiveTagId: exclusive.id, announcedAt: new Date(), promoAt: null }
        : readPromo(formData, null)),
      collectionId: collection.id ?? null,
      sortOrder: 0,
    },
    }),
  ]);

  revalidatePath("/admin", "layout");
  revalidatePath("/store");
  return { ok: `أُضيف «${name}»` };
}

export async function updateStoreItem(
  itemId: string,
  _prev: AdminResult,
  formData: FormData,
): Promise<AdminResult> {
  await requireAdmin("store");

  const parsed = storeItemInput.safeParse({
    kind: formData.get("kind"),
    name: formData.get("name"),
    priceCoins: formData.get("priceCoins") || 0,
    spec: formData.get("spec"),
    plusOnly: formData.get("plusOnly") === "on",
    earnedAfterDays: formData.get("earnedAfterDays") || undefined,
    categoryId: formData.get("categoryId") || undefined,
    limited: formData.get("limited") === "on",
    hidden: formData.get("hidden") === "on",
    sortOrder: formData.get("sortOrder") || undefined,
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "بيانات غير صالحة" };

  const {
    kind,
    name,
    priceCoins,
    spec,
    plusOnly,
    earnedAfterDays,
    categoryId,
    limited,
    hidden,
    sortOrder,
  } = parsed.data;
  const palette = readPalette(formData);
  const hallSkin = readHall(formData, kind);
  const bookSkin = readBook(formData, kind);
  const collection = await readCollection(formData, kind);
  if (collection.error) return { error: collection.error };
  const was = await prisma.storeItem.findUnique({ where: { id: itemId }, select: { promoAt: true, exclusiveTagId: true, spec: true } });
  const promo = readPromo(formData, was?.promoAt ?? null);
  await prisma.storeItem.update({
    where: { id: itemId },
    data: {
      // الحصريُّ لا بطاقةَ إعلانٍ له (القاعدة ٤٧٩).
      ...(was?.exclusiveTagId ? { ...promo, promoAt: null } : promo),
      kind,
      name,
      priceCoins,
      spec: specFor(kind, palette, spec || was?.spec || DEFAULT_SPEC, hallSkin, bookSkin),
      plusOnly,
      earnedAfterDays: earnedAfterDays && earnedAfterDays > 0 ? earnedAfterDays : null,
      ...(formData.has("categoryId") ? { categoryId: categoryId || null } : {}),
      limited,
      hidden,
      palette,
      hallSkin,
      bookSkin,
      collectionId: collection.id,
      sortOrder: sortOrder ?? undefined,
    },
  });

  revalidatePath("/admin", "layout");
  revalidatePath("/store");
  return { ok: "حُفظ" };
}

// ───────────────────────── تصنيفات المتجر (اللوحة) ─────────────────────────

export async function createCategory(_prev: AdminResult, formData: FormData): Promise<AdminResult> {
  await requireAdmin("store");

  const parsed = categoryInput.safeParse({
    name: formData.get("name"),
    slug: formData.get("slug"),
    sortOrder: formData.get("sortOrder") || undefined,
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "بيانات غير صالحة" };

  const { name, slug, sortOrder } = parsed.data;
  const taken = await prisma.storeCategory.findUnique({ where: { slug } });
  if (taken) return { error: "المعرّف مستعمل" };

  const last = await prisma.storeCategory.findFirst({
    orderBy: { sortOrder: "desc" },
    select: { sortOrder: true },
  });

  await prisma.storeCategory.create({
    data: { name, slug, sortOrder: sortOrder ?? (last?.sortOrder ?? 0) + 1 },
  });

  revalidatePath("/admin", "layout");
  revalidatePath("/store");
  return { ok: `أُضيف تصنيف «${name}»` };
}

export async function updateCategory(
  categoryId: string,
  _prev: AdminResult,
  formData: FormData,
): Promise<AdminResult> {
  await requireAdmin("store");

  const parsed = categoryInput.safeParse({
    name: formData.get("name"),
    slug: formData.get("slug"),
    sortOrder: formData.get("sortOrder") || undefined,
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "بيانات غير صالحة" };

  const { name, slug, sortOrder } = parsed.data;
  const taken = await prisma.storeCategory.findUnique({ where: { slug } });
  if (taken && taken.id !== categoryId) return { error: "المعرّف مستعمل" };

  await prisma.storeCategory.update({
    where: { id: categoryId },
    data: {
      name,
      slug,
      sortOrder: sortOrder ?? undefined,
      active: formData.get("active") === "on",
    },
  });

  revalidatePath("/admin", "layout");
  revalidatePath("/store");
  return { ok: "حُفظ" };
}

/** حذف تصنيف لا يحذف أصنافه: تعود بلا تصنيف، ولا يضيع ما اشتراه أحد. */
export async function deleteCategory(categoryId: string): Promise<void> {
  await requireAdmin("store");
  await prisma.storeCategory.delete({ where: { id: categoryId } });
  revalidatePath("/admin", "layout");
  revalidatePath("/store");
}

// ───────────────────────── مجموعات المتجر ومُدَده ─────────────────────────

/** الأرقام كما تُكتب: «٢٥» تُقرأ ٢٥. */
const digits = (raw: FormDataEntryValue | null) =>
  Number(String(raw ?? "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).trim());

const COLLECTION_KINDS = ["CHARM", "FRAME", "THEME", "GALLERY"] as const;

/**
 * مجموعةٌ داخل نوعٍ واحد — **بقرار المالك**: «مجموعة الورود» تشارمز تُعرض
 * معاً في المتجر، وما بلا مجموعةٍ يقع في «التشارمز الأخرى». غيرُ التصنيف:
 * التصنيفُ شريحةٌ في أعلى المتجر.
 */
export async function createCollection(formData: FormData): Promise<void> {
  await requireAdmin("store");
  const name = String(formData.get("name") ?? "").trim().slice(0, 40);
  const kind = String(formData.get("kind") ?? "");
  // و«مختلطة» نوعٌ فارغ: تشارم وإطارٌ وثيمٌ في مجموعةٍ واحدة (القاعدة ١٩٧).
  const mixed = kind === "MIXED";
  if (!name || (!mixed && !(COLLECTION_KINDS as readonly string[]).includes(kind))) return;
  await prisma.storeCollection.create({
    data: {
      name,
      kind: mixed ? null : (kind as (typeof COLLECTION_KINDS)[number]),
      sortOrder: digits(formData.get("sortOrder")) || 0,
    },
  });
  revalidatePath("/admin", "layout");
}

/** حذفُ المجموعة لا يحذف أصنافها: تعود إلى «الأخرى». */
export async function deleteCollection(collectionId: string): Promise<void> {
  await requireAdmin("store");
  await prisma.storeCollection.delete({ where: { id: collectionId } });
  revalidatePath("/admin", "layout");
}

/** تعديلُ المجموعة: اسمُها ونوعُها وترتيبُها. وتغييرُ النوع لا يُخرج أصنافَها — تبقى فيها. */
export async function updateCollection(collectionId: string, _prev: AdminResult, formData: FormData): Promise<AdminResult> {
  await requireAdmin("store");
  const name = String(formData.get("name") ?? "").trim().slice(0, 40);
  const kind = String(formData.get("kind") ?? "");
  const mixed = kind === "MIXED";
  if (!name) return { error: "اكتب اسم المجموعة" };
  if (!mixed && !(COLLECTION_KINDS as readonly string[]).includes(kind)) return { error: "اختر النوع" };
  await prisma.storeCollection.update({
    where: { id: collectionId },
    data: {
      name,
      kind: mixed ? null : (kind as (typeof COLLECTION_KINDS)[number]),
      sortOrder: digits(formData.get("sortOrder")) || 0,
    },
  });
  revalidatePath("/admin", "layout");
  return { ok: "حُفظ" };
}

/**
 * مدّةٌ وسعرُها — **بقرار المالك**: «يوم بـ٢٥، خمسة أيام بـ٥٠، شهر بـ١٥٠».
 * الصنفُ الذي له مُدَد يُشترى بمدّة، وما انتهت مدّتُه يُنزع ويُشترى ثانيةً.
 * والمدّةُ نفسُها مرّتين تُحدَّث لا تتكرّر.
 */
export async function addItemPlan(itemId: string, formData: FormData): Promise<void> {
  await requireAdmin("store");
  const days = Math.round(digits(formData.get("days")));
  const priceCoins = Math.round(digits(formData.get("priceCoins")));
  if (!(days >= 1 && days <= 3650) || !(priceCoins >= 1 && priceCoins <= 1_000_000)) return;
  await prisma.storeItemPlan.upsert({
    where: { itemId_days: { itemId, days } },
    create: { itemId, days, priceCoins },
    update: { priceCoins },
  });
  revalidatePath("/admin", "layout");
}

/**
 * مدّةُ عرض الصنف — **بقرار المالك**: «خمسة أيام» تعني أنّه يُخفى من المتجر بعدها
 * ويُرى «مخفي» هنا، والكنسُ في الخادم يكتبه (`expireListings`). وصفرٌ يلغي الموعد.
 * والمدّةُ تُحسب من ساعة الحفظ، وحفظٌ ثانٍ يبدأها من جديد.
 */
export async function setItemHideAt(itemId: string, formData: FormData): Promise<void> {
  await requireAdmin("store");
  const days = Math.round(digits(formData.get("days")));
  if (!(days >= 0 && days <= 365)) return;
  await prisma.storeItem.update({
    where: { id: itemId },
    data: { hideAt: days === 0 ? null : new Date(Date.now() + days * 86_400_000) },
  });
  revalidatePath("/admin", "layout");
}

export async function dropItemPlan(planId: string): Promise<void> {
  await requireAdmin("store");
  await prisma.storeItemPlan.delete({ where: { id: planId } });
  revalidatePath("/admin", "layout");
}

// ───────────────────────── باقات النقاط (اللوحة) ─────────────────────────

/**
 * النقاط عملة المتجر، والباقات تُشترى بمالٍ حقيقي.
 *
 * و`sku` معرّف المنتج في App Store وGoogle Play: هو الرابط بين باقتنا
 * وما يشتريه الجهاز، وبه يصل حدثُ RevenueCat فنعرف كم نقاط نودع.
 * وباقةٌ بلا `sku` تبقى مسوّدةً لا تُعرض — فلا يُضغط زرٌّ لا يفتح شيئاً.
 */
const packInput = z.object({
  name: z.string().trim().min(1, "اكتب اسم الباقة").max(40),
  coins: z.coerce.number().int().min(1, "عدد النقاط أكبر من صفر").max(1_000_000),
  /// السعر يُكتب بالريال في اللوحة ويُخزَّن بالهللات: المشرف يفكّر
  /// بالريال، والقاعدة لا تحتمل كسراً عشرياً في المال.
  priceRiyals: z.coerce.number().min(0).max(100_000),
  sku: z.string().trim().max(120).optional(),
  sortOrder: z.coerce.number().int().min(0).max(999).optional(),
});

function readPack(formData: FormData) {
  return packInput.safeParse({
    name: formData.get("name"),
    coins: formData.get("coins"),
    priceRiyals: formData.get("priceHalalasRiyals"),
    sku: formData.get("sku") ?? undefined,
    sortOrder: formData.get("sortOrder") || undefined,
  });
}

export async function createCoinPack(_prev: AdminResult, formData: FormData): Promise<AdminResult> {
  await requireAdmin("store");

  const parsed = readPack(formData);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "بيانات غير صالحة" };

  const { name, coins, priceRiyals, sku, sortOrder } = parsed.data;
  if (sku) {
    const taken = await prisma.coinPack.findFirst({ where: { sku }, select: { id: true } });
    if (taken) return { error: "معرّف المنتج مستعمل في باقةٍ أخرى" };
  }

  const last = await prisma.coinPack.findFirst({
    orderBy: { sortOrder: "desc" },
    select: { sortOrder: true },
  });

  await prisma.coinPack.create({
    data: {
      name,
      coins,
      priceHalalas: Math.round(priceRiyals * 100),
      sku: sku ?? "",
      sortOrder: sortOrder ?? (last?.sortOrder ?? 0) + 1,
    },
  });

  revalidatePath("/admin", "layout");
  return { ok: `أُضيفت باقة «${name}»` };
}

export async function updateCoinPack(
  packId: string,
  _prev: AdminResult,
  formData: FormData,
): Promise<AdminResult> {
  await requireAdmin("store");

  const parsed = readPack(formData);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "بيانات غير صالحة" };

  const { name, coins, priceRiyals, sku, sortOrder } = parsed.data;
  if (sku) {
    const taken = await prisma.coinPack.findFirst({ where: { sku }, select: { id: true } });
    if (taken && taken.id !== packId) return { error: "معرّف المنتج مستعمل في باقةٍ أخرى" };
  }

  await prisma.coinPack.update({
    where: { id: packId },
    data: {
      name,
      coins,
      priceHalalas: Math.round(priceRiyals * 100),
      sku: sku ?? "",
      sortOrder: sortOrder ?? undefined,
      hidden: formData.get("hidden") === "on",
    },
  });

  revalidatePath("/admin", "layout");
  return { ok: "حُفظ" };
}

/**
 * حذف الباقة لا يمسّ ما شُحن بها: صفوف `CoinTopUp` تبقى وتُفرَّغ علاقتها
 * (`SetNull`) — فالرصيد المشحون لا يُسحب من أحدٍ بحذف باقةٍ من العرض.
 */
export async function deleteCoinPack(packId: string): Promise<void> {
  await requireAdmin("store");
  await prisma.coinPack.delete({ where: { id: packId } });
  revalidatePath("/admin", "layout");
}

// ───────────────────────────── الوسوم ─────────────────────────────


const tagInput = z.object({
  name: z.string().trim().min(1, "اكتب اسم الوسم").max(20),
  bg: z.string().trim().regex(HEX_COLOR, "لون الخلفية بصيغة #rrggbb"),
  fg: z.string().trim().regex(HEX_COLOR, "لون النص بصيغة #rrggbb"),
});

function readTag(formData: FormData) {
  return tagInput.safeParse({
    name: formData.get("name"),
    // منتقي اللون يعطي حروفاً كبيرة أحياناً، والقاعدة لا تفرّق — لكن
    // الفحص يفرّق، فتُوحَّد قبله.
    bg: String(formData.get("bg") ?? "").toLowerCase(),
    fg: String(formData.get("fg") ?? "").toLowerCase(),
  });
}

export async function createTag(_prev: AdminResult, formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const parsed = readTag(formData);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "بيانات غير صالحة" };

  const data = parsed.data;
  const last = await prisma.tag.findFirst({ orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
  const tag = await prisma.tag.create({ data: { ...data, sortOrder: (last?.sortOrder ?? 0) + 1 } });
  revalidateTags();
  return { ok: `أُضيف وسم «${data.name}»` };
}

export async function updateTag(
  tagId: string,
  _prev: AdminResult,
  formData: FormData,
): Promise<AdminResult> {
  await requireAdmin();
  const parsed = readTag(formData);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "بيانات غير صالحة" };

  await prisma.tag.update({ where: { id: tagId }, data: parsed.data });
  revalidateTags();
  return { ok: "حُفظ" };
}

export async function deleteTag(tagId: string): Promise<void> {
  await requireAdmin();
  // الحاملون يفقدون الوسم لا حساباتهم — العلاقة `SetNull`.
  await prisma.tag.delete({ where: { id: tagId } });
  revalidateTags();
}

/** منح الوسم لحساب، أو نزعه بقيمة فارغة. */
export async function setUserTag(userId: string, formData: FormData): Promise<void> {
  await requireAdmin();
  const raw = String(formData.get("tagId") ?? "");
  const tagId = raw.length > 0 ? raw : null;
  const tag = tagId
    ? await prisma.tag.findUnique({ where: { id: tagId }, select: { id: true, name: true } })
    : null;
  if (tagId && !tag) throw new Error("الوسم غير موجود");
  const before = await prisma.user.findUnique({ where: { id: userId }, select: { tagId: true } });
  await prisma.user.update({ where: { id: userId }, data: { tagId } });
  /*
    «تهانينا — حصلت على وسم كذا من الإدارة» في خطّ صاحبه — **بقرار
    المالك**: الوسمُ يُمنح مرّةً ويُرى في كل مكان، ولحظتُه تقول متى ولماذا.
    ولا تُكتب لإعادة حفظ الوسم نفسه، ولا لنزعه.
  */
  if (tag && before?.tagId !== tag.id) {
    await prisma.moment.create({ data: { authorId: userId, kind: "TAG_GRANTED", text: tag.name } });
  }
  revalidateTags();
}

/**
 * فتحُ حسابٍ للجميع — للمالك وحده.
 *
 * حسابُ أخبار التطبيق ونحوه: بطاقتُه ولحظاتُه **الموجّهة إلى الدائرة
 * كلها** تُقرأ بلا صداقة، ويقبل طلب إضافةٍ من أيّ أحد. وما خصّ به
 * صاحبُه تصنيفاً أو أشخاصاً بأعيانهم يبقى لهم وحدهم.
 *
 * ولحظاتُه **لا تدخل خطّ أحدٍ قبل أن يُضيفه**: تُقرأ بزيارةٍ مقصودة
 * لملفّه — لا استكشاف عام في آثار (القاعدة ٢)، ولا محتوى يُدفع إلى
 * خطوط الناس بلا إذنهم.
 *
 * وحقلٌ يُمنح لحسابٍ بعينه لا رقمُ عضويةٍ مكتوبٌ في الكود: رقمُ ٣ اليوم
 * قد يصير غيرَه غداً، والمكتوبُ يبقى في ملفٍّ منسيّ.
 */
export async function setOpenAccount(userId: string, open: boolean): Promise<void> {
  await requireAdmin();
  await prisma.user.update({ where: { id: userId }, data: { isOpen: open } });
  revalidateTags();
}

/**
 * فتحُ محادثةٍ خاصّة للكشف النظاميّ (القاعدة ٥٠٠): للمالك وحده، بسببٍ من قائمةٍ مغلقة
 * ومرجعٍ مكتوب (رقمُ الطلب أو الخطاب)، ويُكتب في سجلّ الإشراف قبل أن يُقرأ شيء. والصفحةُ
 * تقرأ صفَّ السجلّ نفسه إذناً بنصف ساعة — فلا تُفتح بلا سطرٍ يدلّ على من فتحها ولماذا.
 */
export async function openConversationRecord(userId: string, conversationId: string, formData: FormData): Promise<void> {
  const admin = await requireOwner();
  const purpose = String(formData.get("purpose") ?? "");
  const reference = String(formData.get("reference") ?? "").trim().slice(0, 200);
  if (!(DISCLOSURE_PURPOSES as readonly string[]).includes(purpose)) throw new Error("اختر سبب الكشف");
  if (reference.length < 3) throw new Error("اكتب مرجع الطلب");

  const conversation = await prisma.conversation.findFirst({
    where: { id: conversationId, OR: [{ aId: userId }, { bId: userId }] },
    select: { id: true },
  });
  if (!conversation) throw new Error("المحادثة غير موجودة");

  const log = await prisma.moderationLog.create({
    data: { adminId: admin.id, ownerId: userId, action: "DM_DISCLOSED", targetId: conversationId, snippet: `${purpose} — ${reference}` },
    select: { id: true },
  });
  redirect(`/admin/u/${userId}/dm/${conversationId}?grant=${log.id}`);
}

function revalidateTags() {
  revalidatePath("/admin", "layout");
  revalidatePath("/");
  revalidatePath("/me");
  revalidatePath("/circle");
}

/**
 * ما تحمله الحزمة من أصناف.
 *
 * الحزمة صنفٌ لا يُلبَس: شراؤها يملّك ما بداخلها. وما يُشترى يُرى قبل
 * شرائه (القاعدة ٦: لا صناديق عشوائية)، فبطاقتُها في المتجر ترسم ما
 * فيها وتعدّه — ومن هنا يُملأ.
 *
 * ولا تحمل حزمةٌ حزمةً: عشٌّ يُحسب بلا قاع.
 */
export async function addToBundle(bundleId: string, formData: FormData): Promise<void> {
  await requireAdmin("store");

  const itemId = String(formData.get("itemId") ?? "");
  if (!itemId) return;
  if (itemId === bundleId) throw new Error("الحزمة لا تحمل نفسها");

  const [bundle, item] = await Promise.all([
    prisma.storeItem.findUnique({ where: { id: bundleId }, select: { kind: true } }),
    prisma.storeItem.findUnique({ where: { id: itemId }, select: { kind: true } }),
  ]);
  if (!bundle || bundle.kind !== "BUNDLE") throw new Error("هذا ليس حزمة");
  if (!item) throw new Error("الصنف غير موجود");
  if (item.kind === "BUNDLE") throw new Error("الحزمة لا تحمل حزمة");

  await prisma.bundleItem.upsert({
    where: { bundleId_itemId: { bundleId, itemId } },
    create: { bundleId, itemId },
    update: {},
  });

  revalidatePath("/admin", "layout");
  revalidatePath("/store");
}

export async function dropFromBundle(bundleId: string, itemId: string): Promise<void> {
  await requireAdmin("store");
  await prisma.bundleItem.deleteMany({ where: { bundleId, itemId } });
  revalidatePath("/admin", "layout");
  revalidatePath("/store");
}

export async function deleteStoreItem(itemId: string): Promise<void> {
  await requireAdmin("store");
  await prisma.storeItem.delete({ where: { id: itemId } });
  revalidatePath("/admin", "layout");
  revalidatePath("/store");
}

export async function grantCredit(userId: string, riyals: number): Promise<void> {
  await requireAdmin();
  await prisma.user.update({
    where: { id: userId },
    data: { coins: { increment: Math.round(riyals * 100) } },
  });
  revalidatePath("/admin", "layout");
}

/**
 * منح صلاحية اللوحة وسحبها — للمالك وحده.
 *
 * لا يُمنح دور `ADMIN` لأحد: المالك واحد، وما يُمنح مدىً يُسحب بضغطة،
 * ولا يستطيع الممنوح أن يرفع نفسه ولا أن يمنح غيره.
 */
export async function setAdminScope(userId: string, formData: FormData): Promise<void> {
  const owner = await requireOwner();
  const raw = String(formData.get("scope") ?? "NONE");
  const scope = raw === "ALL" || raw === "STORE" || raw === "REPORTS" ? raw : "NONE";
  /*
    والإشراف على المحتوى صلاحيةٌ ثانية في النموذج نفسه، لا نموذجٌ ثانٍ:
    المالك يقرّر الدرجتين لشخصٍ واحد في نظرةٍ واحدة. وهي **مستقلّة** عن
    المدى: من يدير المتجر لا يحتاج أن يقرأ لحظات الناس، ومن يراجع
    البلاغات لا يحتاج مفاتيح المتجر.
  */
  const moderate = formData.get("moderate") === "on";
  // و«المدونة» ثالثةٌ مستقلّة (القاعدة ٤٩٠): من يكتب الشروح لا يحتاج اللوحة.
  const blog = formData.get("blog") === "on";
  // المالك لا يُنقص نفسه من حيث لا يدري.
  if (userId === owner.id) return;
  await prisma.user.update({
    where: { id: userId },
    data: { adminScope: scope, canModerate: moderate, canBlog: blog },
  });
  // من صار مشرفاً لا يُحظر (القاعدة ٣١٨): ما سبق من حظرٍ عليه يُرفع.
  if (scope === "ALL") await prisma.block.deleteMany({ where: { blockedId: userId } });
  revalidatePath("/admin", "layout");
}

/**
 * إعادةُ ضبط التحقّق الثنائيّ لمشرفٍ فقد جوّاله (القاعدة ٤٩٣): للمالك وحده، ولا على نفسه —
 * المالكُ يُعاد ضبطُه من الخادم (`OPS.md`). والسرُّ يُمحى فتسقط جلساتُ لوحته في الحال
 * (بصمتُه في الكوكي)، ويضبطه من جديد مع دخوله التالي.
 */
export async function resetTotp(userId: string): Promise<void> {
  const owner = await requireOwner();
  if (userId === owner.id) return;
  await prisma.user.update({ where: { id: userId }, data: { totpSecret: null, totpStep: null, panelDevice: null, panelUntil: null } });
  revalidatePath("/admin", "layout");
}

// ─────────────────────── الإشراف على المحتوى ───────────────────────

/**
 * الإشراف: المالك، أو مشرفٌ مُنح `canModerate`.
 *
 * ويُقرأ من الصفّ في كل إجراء لا من الجلسة: هذه الأبواب تقرأ لحظات الناس
 * وتحذفها، فلا يكفي أن تكون الصفحة مخفيّة (القاعدة ١٣).
 */
async function requireModerator() {
  const user = await requirePanel();
  const row = await prisma.user.findUnique({
    where: { id: user.id },
    select: { role: true, canModerate: true },
  });
  if (row?.role !== "ADMIN" && !row?.canModerate) throw new Error("هذا للمشرفين");
  return user;
}

// ───────────────────────────── الدعم الفني ─────────────────────────────

/**
 * ردُّ الموظّف على التذكرة (القاعدة ٤٨٠): سطرٌ جديد في محادثتها لا تعديلٌ لردٍّ سابق،
 * ويصل صاحبَها بريداً بقالب آثار من صندوق الدعم (Zoho) وجرساً في التطبيق (كنسُ الخادم
 * ← `pushTicketReplies`). و`reply` يُكتب بآخر ردّ لنسخٍ قديمة من التطبيق تقرؤه وحده.
 * والمغلقةُ نهائياً لا يُردّ فيها حتى تُعاد.
 */
export async function replyTicket(
  ticketId: string,
  _prev: AdminResult,
  formData: FormData,
): Promise<AdminResult> {
  const admin = await requireAdmin("reports");
  const reply = String(formData.get("reply") ?? "").trim().slice(0, 1200);
  if (reply.length < 2) return { error: "اكتب الردّ" };

  const ticket = await prisma.supportTicket.findUnique({
    where: { id: ticketId },
    select: {
      id: true,
      number: true,
      email: true,
      name: true,
      body: true,
      userId: true,
      lockedAt: true,
      user: { select: { name: true, email: true } },
    },
  });
  if (!ticket) return { error: "غير موجودة" };
  if (ticket.lockedAt) return { error: "التذكرة مغلقة نهائياً — أعد فتحها أولاً" };

  const now = new Date();
  await prisma.$transaction([
    prisma.ticketMessage.create({ data: { ticketId, fromStaff: true, staffId: admin.id, body: reply } }),
    prisma.supportTicket.update({
      where: { id: ticketId },
      data: { reply, repliedAt: now, lastAt: now },
    }),
  ]);

  // البريدُ لكلّ من له بريد: من كتب من الموقع، ومن له حسابٌ ببريد — ومعه رابطُ تذكرته.
  const to = ticket.email ?? ticket.user?.email ?? null;
  if (to) {
    void mailReply({
      to,
      name: ticket.user?.name ?? ticket.name,
      number: ticket.number,
      question: ticket.body,
      reply,
      url: ticket.userId && hasSite() ? `${SITE_URL.replace(/\/+$/, "")}/tickets/${ticket.id}` : null,
    });
  }

  revalidatePath("/admin", "layout");
  return { ok: to ? "أُرسل الردّ — وصل بريدَه وتنبيهاً في التطبيق" : "أُرسل الردّ — يصله تنبيهاً في التطبيق" };
}

/**
 * إغلاقُ التذكرة: «أغلق» يعني أنّ المسألة انتهت ويبقى لصاحبها أن يعيد فتحها بتعليق،
 * و«أغلق نهائياً» لا يُكتب فيها بعده — و«أعد فتحها» يرفع الاثنين (القاعدة ٤٨٠).
 */
export async function setTicketState(ticketId: string, to: "close" | "lock" | "reopen"): Promise<void> {
  await requireAdmin("reports");
  const data =
    to === "close"
      ? { closed: true }
      : to === "lock"
        ? { closed: true, lockedAt: new Date() }
        : { closed: false, lockedAt: null };
  await prisma.supportTicket.update({ where: { id: ticketId }, data });
  revalidatePath("/admin", "layout");
}

/** يُعيد حقلَي الردّ القديمين (`reply`/`repliedAt`) إلى آخر ردٍّ باقٍ — تقرؤهما نسخٌ قديمة من التطبيق. */
async function syncLegacyReply(ticketId: string) {
  const last = await prisma.ticketMessage.findFirst({
    where: { ticketId, fromStaff: true },
    orderBy: { createdAt: "desc" },
    select: { body: true, createdAt: true },
  });
  await prisma.supportTicket.update({
    where: { id: ticketId },
    data: { reply: last?.body ?? null, repliedAt: last?.createdAt ?? null },
  });
}

/**
 * تعديلُ ردّ الفريق (القاعدة ٤٨٠) — النصُّ في التذكرة يتغيّر، وما خرج بريداً وتنبيهاً
 * لا يُسحب. وردُّ الفريق وحده: تعليقُ صاحبها كلامُه لا يُعدَّل عنه.
 */
export async function editTicketReply(messageId: string, _prev: AdminResult, formData: FormData): Promise<AdminResult> {
  await requireAdmin("reports");
  const body = String(formData.get("body") ?? "").trim().slice(0, 1200);
  if (body.length < 2) return { error: "اكتب الردّ" };
  const row = await prisma.ticketMessage.findUnique({ where: { id: messageId }, select: { ticketId: true, fromStaff: true } });
  if (!row?.fromStaff) return { error: "غير موجود" };
  await prisma.ticketMessage.update({ where: { id: messageId }, data: { body } });
  await syncLegacyReply(row.ticketId);
  revalidatePath("/admin", "layout");
  revalidatePath(`/tickets/${row.ticketId}`);
  return { ok: "عُدّل الردّ" };
}

/** حذفُ ردٍّ من التذكرة — يختفي من صفحة صاحبها، وما وصله بريداً يبقى في بريده. */
export async function deleteTicketReply(messageId: string): Promise<AdminResult> {
  await requireAdmin("reports");
  const row = await prisma.ticketMessage.findUnique({ where: { id: messageId }, select: { ticketId: true, fromStaff: true } });
  if (!row?.fromStaff) return { error: "غير موجود" };
  await prisma.ticketMessage.delete({ where: { id: messageId } });
  await syncLegacyReply(row.ticketId);
  revalidatePath("/admin", "layout");
  revalidatePath(`/tickets/${row.ticketId}`);
  return { ok: "حُذف الردّ" };
}

/**
 * حذفُ التذكرة من كلّ مكان: صفُّها ورسائلُها ومرفقاتُها في القاعدة (`Cascade`)، وبكسلاتُ
 * مرفقاتها في السحابة قبلها (القاعدة ١٠٤) — فتختفي من اللوحة و«تذاكري» والتطبيق معاً.
 */
export async function deleteTicket(ticketId: string): Promise<AdminResult> {
  await requireAdmin("reports");
  const files = await prisma.ticketFile.findMany({ where: { ticketId }, select: { key: true } });
  const keys = files.map((file) => file.key).filter((key): key is string => !!key);
  if (keys.length) await deleteObjects(keys).catch(() => {});
  const gone = await prisma.supportTicket.deleteMany({ where: { id: ticketId } });
  if (!gone.count) return { error: "غير موجودة" };
  revalidatePath("/admin", "layout");
  revalidatePath("/tickets");
  return { ok: "حُذفت التذكرة" };
}

export async function setItemImage(itemId: string, formData: FormData): Promise<void> {
  const admin = await requireAdmin("store");
  const { file, width, height } = picture(formData);
  const media = await storeUpload(admin.id, file, width, height);

  /*
     فراغُ الإطار الأوسط يُقاس في المتصفّح وقت الرفع (`measureHole`):
     الخادم لا يفكّ PNG بلا مكتبة، والقياسُ نسبةٌ لا بكسلات. وبلا قياسٍ
     يُمحى المحفوظ فلا يبقى قياسُ صورةٍ ذهبت على صورةٍ جديدة.
  */
  const raw = Number(formData.get("hole"));
  const hole = Number.isFinite(raw) && raw >= 20 && raw <= 99 ? Math.round(raw) : null;

  /*
    إطارٌ ملوّن يُرسم في المتصفّح صورةً شفّافة (القاعدة ٤٧٥) ويحمل تدرّجه نصّاً معه: يبقى
    `spec` لما يرسم اللونَ وحده. وضبطُ الصورة السابقة لا يصحّ على صورةٍ جديدة فيُمحى.
  */
  const spec = String(formData.get("spec") ?? "").trim();
  const before = await prisma.storeItem.findUnique({ where: { id: itemId }, select: { mediaId: true } });
  await prisma.storeItem.update({
    where: { id: itemId },
    data: {
      mediaId: media.id,
      frameHole: hole,
      fit: null,
      ...(spec && /^(conic|linear|radial)-gradient\([^;{}<>]{1,600}\)$/.test(spec) ? { spec } : {}),
    },
  });
  // والسابقةُ تذهب ببكسلاتها (القاعدة ١٠٤).
  if (before?.mediaId && before.mediaId !== media.id) await dropMedia([before.mediaId]);
  revalidatePath("/admin", "layout");
  revalidatePath("/store");
  revalidatePath("/");
}

/**
 * ضبطُ الإطار أو التشارم على الصورة (القاعدة ٤٧٥): إزاحةٌ ومقاس يُكتبان «x,y,s» —
 * `parseFit` يحصرهما في حدودهما، فقيمةٌ مزوّرة لا تُخرج الرسمَ عن الشاشة.
 */
export async function setItemFit(itemId: string, fit: { x: number; y: number; s: number }): Promise<string | null> {
  await requireAdmin("store");
  const item = await prisma.storeItem.findUnique({ where: { id: itemId }, select: { kind: true } });
  if (!item || (item.kind !== "FRAME" && item.kind !== "CHARM")) return "الصنف غير موجود";
  await prisma.storeItem.update({ where: { id: itemId }, data: { fit: formatFit(fit) } });
  revalidatePath("/admin", "layout");
  revalidatePath("/store");
  return null;
}

/** فراغُ الإطار باليد — حين يُخطئ القياسُ الآليّ أو لا يُحفظ. */
export async function setFrameHole(itemId: string, formData: FormData): Promise<void> {
  await requireAdmin("store");
  const raw = Number(String(formData.get("hole") ?? "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))));
  const hole = Number.isFinite(raw) && raw >= 20 && raw <= 99 ? Math.round(raw) : null;
  await prisma.storeItem.update({ where: { id: itemId }, data: { frameHole: hole } });
  revalidatePath("/admin", "layout");
}

/**
 * غلافُ الثيم في اللوحة — صورةٌ ثانية غير صورة الصنف.
 *
 * الثيم يملأ خلفية التطبيق، والغلاف يجلس في رأس الشاشة: صورةٌ واحدة
 * لا تصلح للاثنين، فالأولى تُقصّ في شريطٍ عريض والثانية تُمدَّد على
 * شاشةٍ كاملة.
 */
export async function setItemCover(itemId: string, formData: FormData): Promise<void> {
  const admin = await requireAdmin("store");
  const { file, width, height } = picture(formData);
  const media = await storeUpload(admin.id, file, width, height);

  const before = await prisma.storeItem.findUnique({
    where: { id: itemId },
    select: { coverMediaId: true },
  });
  await prisma.storeItem.update({ where: { id: itemId }, data: { coverMediaId: media.id } });
  // والسابق يذهب ببكسلاته: ما لا يشير إليه شيء لا يبقى في السحابة.
  if (before?.coverMediaId) await dropMedia([before.coverMediaId]);

  revalidatePath("/admin", "layout");
  revalidatePath("/store");
}

export async function clearItemCover(itemId: string): Promise<void> {
  await requireAdmin("store");
  const before = await prisma.storeItem.findUnique({
    where: { id: itemId },
    select: { coverMediaId: true },
  });
  await prisma.storeItem.update({ where: { id: itemId }, data: { coverMediaId: null } });
  if (before?.coverMediaId) await dropMedia([before.coverMediaId]);
  revalidatePath("/admin", "layout");
  revalidatePath("/store");
}

/**
 * صورةُ بطاقة الإعلان (القاعدة ٢٧٢): تظهر في البطاقة عند فتح التطبيق بدل صورة
 * الصنف. والسابقةُ تذهب ببكسلاتها (القاعدة ١٠٤).
 */
export async function setItemPromo(itemId: string, formData: FormData): Promise<void> {
  const admin = await requireAdmin("store");
  const { file, width, height } = picture(formData);
  const media = await storeUpload(admin.id, file, width, height);
  const before = await prisma.storeItem.findUnique({ where: { id: itemId }, select: { promoMediaId: true } });
  await prisma.storeItem.update({ where: { id: itemId }, data: { promoMediaId: media.id } });
  if (before?.promoMediaId) await dropMedia([before.promoMediaId]);
  revalidatePath("/admin", "layout");
}

export async function clearItemPromo(itemId: string): Promise<void> {
  await requireAdmin("store");
  const before = await prisma.storeItem.findUnique({ where: { id: itemId }, select: { promoMediaId: true } });
  await prisma.storeItem.update({ where: { id: itemId }, data: { promoMediaId: null } });
  if (before?.promoMediaId) await dropMedia([before.promoMediaId]);
  revalidatePath("/admin", "layout");
}

/**
 * صورُ قاعة المعرض (القاعدة ٣٥٠): نقشُ الجدار، ونقشُ الأرضيّة، وإطارُ الصورة. الخانةُ من
 * قائمةٍ مغلقة — اسمُ عمودٍ يأتي من النموذج لا يُكتب كما هو — والسابقةُ تذهب ببكسلاتها.
 */
const HALL_IMAGE = {
  wall: "hallWallMediaId",
  floor: "hallFloorMediaId",
  frame: "hallFrameMediaId",
  // وصورُ ثوب الكتاب (القاعدة ٤٠٦): الغلافُ صورةُ الصنف نفسها، والورقُ والخاتمة.
  bookCover: "mediaId",
  bookPaper: "bookPaperMediaId",
  bookEnd: "bookEndMediaId",
} as const;
type HallSlot = keyof typeof HALL_IMAGE;

export async function setHallImage(itemId: string, slot: HallSlot, formData: FormData): Promise<void> {
  const admin = await requireAdmin("store");
  const column = HALL_IMAGE[slot];
  if (!column) throw new Error("خانة غير معروفة");
  const { file, width, height } = picture(formData);
  const media = await storeUpload(admin.id, file, width, height);
  const before = await prisma.storeItem.findUnique({ where: { id: itemId }, select: { [column]: true } });
  await prisma.storeItem.update({ where: { id: itemId }, data: { [column]: media.id } });
  const old = (before as Record<string, string | null> | null)?.[column];
  if (old) await dropMedia([old]);
  revalidatePath("/admin", "layout");
}

export async function clearHallImage(itemId: string, slot: HallSlot): Promise<void> {
  await requireAdmin("store");
  const column = HALL_IMAGE[slot];
  if (!column) return;
  const before = await prisma.storeItem.findUnique({ where: { id: itemId }, select: { [column]: true } });
  await prisma.storeItem.update({ where: { id: itemId }, data: { [column]: null } });
  const old = (before as Record<string, string | null> | null)?.[column];
  if (old) await dropMedia([old]);
  revalidatePath("/admin", "layout");
}

export async function clearItemImage(itemId: string): Promise<void> {
  await requireAdmin("store");
  await prisma.storeItem.update({
    where: { id: itemId },
    data: { mediaId: null, frameHole: null },
  });
  revalidatePath("/admin", "layout");
  revalidatePath("/store");
}

/**
 * حال التخزين.
 *
 * رقمان لا رأي: كم ملفاً في السحابة وكم بقي في القاعدة. ومن لا يرى
 * الأرقام لا يعرف أنّ النقل جرى أصلاً.
 */
export async function storageState(): Promise<{
  cloud: boolean;
  bucket: string | null;
  inCloud: number;
  inDb: number;
  dbBytes: number;
}> {
  // إجراءُ خادمٍ يُنادى بـPOST من أيّ أحد: اسمُ الدلو وأحجامُ القاعدة للمالك وحده.
  await requireOwner();
  await requireOwner();

  const [inCloud, inDb, sum] = await Promise.all([
    prisma.media.count({ where: { key: { not: null } } }),
    prisma.media.count({ where: { key: null, bytes: { not: null } } }),
    prisma.$queryRaw<{ total: bigint | null }[]>`
      SELECT SUM(OCTET_LENGTH("bytes"))::bigint AS total FROM "Media" WHERE "bytes" IS NOT NULL
    `,
  ]);

  return {
    cloud: cloudReady(),
    bucket: process.env.R2_BUCKET ?? null,
    inCloud,
    inDb,
    dbBytes: Number(sum[0]?.total ?? 0),
  };
}

/**
 * ينقل دفعةً من الملفات إلى السحابة بطلب المالك.
 *
 * النقل يجري وحده مع الكنس، وهذا الزرّ للمن لا يريد الانتظار. والدفعة
 * محدودة كي لا يتجاوز الطلب مهلته على خادمٍ مجانيّ.
 */
export async function moveMediaToCloud(
  _prev: AdminResult,
  _formData: FormData,
): Promise<AdminResult> {
  await requireOwner();
  if (!cloudReady()) return { error: "مفاتيح R2 غير مضبوطة" };

  try {
    const moved = await migrateToCloud(60);
    revalidatePath("/admin", "layout");
    return { ok: moved > 0 ? `نُقل ${moved}` : "لا شيء ينتظر النقل" };
  } catch (problem) {
    return { error: problem instanceof Error ? problem.message : "تعذّر النقل" };
  }
}

/**
 * يفحص الدلو فعلاً — كتابةٌ وقراءةٌ وحذف — ويردّ ما قاله.
 *
 * «مربوطة» في الشاشة تقرأ المتغيّرات لا الدلو، فقد تكون المفاتيح
 * مكتوبةً والرفع يسقط. وهذا الزرّ يقول أيّهما.
 */
export async function testStorage(_prev: AdminResult, _formData: FormData): Promise<AdminResult> {
  await requireOwner();
  const verdict = await probeBucket();
  return verdict.ok ? { ok: `الدلو يعمل · ${verdict.detail}` } : { error: verdict.detail };
}

// ───────────────────────────── تغيير البريد ─────────────────────────────

/**
 * البريد يُصغَّر دائماً.
 *
 * الدخول يبحث عن البريد مُصغَّراً (`credentials` أعلاه)، فلو حُفظ
 * «Ali@Athar.sa» كما كُتب لما وجده البحث أبداً — يُحفظ الحساب ولا يُدخَل
 * إليه. والتصغير هنا وفي الدخول واحد، لا تصادفاً بل لأنّه مكتوبٌ مرّتين
 * بنفس المخطّط.
 */
const emailInput = z.object({
  email: z.string().trim().toLowerCase().email("بريد غير صالح").max(120),
});

/**
 * يفحص بريداً جديداً لحسابٍ بعينه.
 *
 * فحصٌ واحد للطريقين — صاحبُ الحساب من الخصوصية، والمالكُ من اللوحة —
 * فلا يفترق ما يُقبل هنا عمّا يُقبل هناك.
 *
 * والحجز يُفحص قبل الكتابة وتُمسك الكتابة أيضاً: بين الفحص والكتابة
 * لحظةٌ يسع فيها طلبٌ آخر أن يأخذ البريد، وقيدُ الفرادة في القاعدة هو
 * الحَكَم الأخير لا الفحص.
 */
async function readNewEmail(
  userId: string,
  formData: FormData,
): Promise<{ email: string } | { error: string }> {
  const parsed = emailInput.safeParse({ email: formData.get("email") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "بريد غير صالح" };

  const email = parsed.data.email;
  const row = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
  if (!row) return { error: "لا يوجد هذا الحساب" };
  if (row.email === email) return { error: "هذا بريده الحالي" };

  const taken = await prisma.user.findFirst({
    where: { email, id: { not: userId } },
    select: { id: true },
  });
  if (taken) return { error: "هذا البريد مستعمل في حسابٍ آخر" };

  return { email };
}

/** يكتب البريد، ويترجم اصطدام قيد الفرادة إلى رسالةٍ لا صفحة خطأ. */
async function writeEmail(userId: string, email: string): Promise<AdminResult> {
  try {
    await prisma.user.update({ where: { id: userId }, data: { email } });
    return { ok: `صار البريد ${email}` };
  } catch {
    return { error: "هذا البريد مستعمل في حسابٍ آخر" };
  }
}

/**
 * تغيير البريد من صفحة الخصوصية — بكلمة المرور.
 *
 * البريد هو اسم الدخول، فتغييرُه تغييرُ مفتاحِ الباب. وجهازٌ مفتوحٌ في
 * يد غيرك لا يجب أن ينقل حسابك إلى عنوانه بضغطتين — ولهذا تُطلب كلمة
 * المرور كما تُطلب عند الحذف.
 *
 * ولا يُرسَل إلى العنوان الجديد ما يؤكّده: لا بريد صادر في المنظومة
 * بعد. فالتأكيد بالرابط يأتي يوم يُربط مزوّدُ بريد، ويُكتب حينها عمودٌ
 * «مؤكَّد» — وحتى ذلك اليوم كلمةُ المرور هي الحارس.
 */
export async function changeEmail(_prev: AdminResult, formData: FormData): Promise<AdminResult> {
  const user = await requirePanel();

  const password = String(formData.get("password") ?? "");
  const row = await prisma.user.findUnique({
    where: { id: user.id },
    select: { passwordHash: true },
  });
  if (!row) return { error: "لا يوجد هذا الحساب" };
  // ومن لا كلمةَ له: الجلسةُ دليلُه، وبابُ مزوّده يبقى بعد التغيير.
  if (row.passwordHash && !(await verifyPassword(password, row.passwordHash))) {
    return { error: "كلمة المرور غير صحيحة" };
  }

  const checked = await readNewEmail(user.id, formData);
  if ("error" in checked) return checked;

  const result = await writeEmail(user.id, checked.email);
  revalidatePath("/settings/privacy");
  revalidatePath("/me");
  return result;
}

/**
 * تغيير بريد حسابٍ من اللوحة — للمالك وحده.
 *
 * وليست هذه صرامةً زائدة: من يغيّر بريد حسابٍ يملك الحساب: ينقله إلى
 * عنوانٍ يقرأه هو. فلو مُنحت للوحة كاملةً لصار كلُّ مشرفٍ قادراً على
 * أخذ حساب المالك نفسه. تُمنح الصلاحيات من هنا، ولا تُمنح هذه.
 */
export async function setUserEmail(
  userId: string,
  _prev: AdminResult,
  formData: FormData,
): Promise<AdminResult> {
  await requireOwner();

  const checked = await readNewEmail(userId, formData);
  if ("error" in checked) return checked;

  const result = await writeEmail(userId, checked.email);
  revalidatePath("/admin", "layout");
  return result;
}

// ───────────────────────── البلاغات والكلمات الممنوعة ─────────────────────────

/**
 * البلاغ يُحسم يدوياً: يُبقى أو يُحذف.
 *
 * الفلترة الآلية تقرأ الكلمات وحدها، والبلاغ يقرأه إنسان — ولهذا لا
 * يُحذف شيء بمجرّد وصول بلاغ. و«حُذف» يمسح اللحظة أو القصة أو الرسالة
 * ويُبقي صفَّ البلاغ سجلّاً: من بلّغ، ومتى، وعلى ماذا — وإلا صار تكرار
 * المخالفة من نفس الحساب غير مرئي.
 */
export async function decideReport(
  reportId: string,
  formData: FormData,
): Promise<void> {
  const admin = await requireAdmin("reports");
  const state = formData.get("state") === "REMOVED" ? "REMOVED" : "KEPT";

  const report = await prisma.report.findUnique({ where: { id: reportId } });
  if (!report) return;

  if (state === "REMOVED") {
    // المعرّف بلا مفتاحٍ أجنبي، فالحذف بـ`deleteMany`: ما ذهب قبلُ لا يرمي.
    if (report.target === "MOMENT") {
      // وصورُها معها (القاعدتان ١٠٤ و٣٤٣) — كان الحذفُ هنا يترك بكسلاتها.
      const gone = await prisma.moment.findUnique({
        where: { id: report.targetId },
        select: { mediaId: true, videoId: true, photos: { select: { mediaId: true, videoId: true } } },
      });
      await prisma.moment.deleteMany({ where: { id: report.targetId } });
      if (gone) await dropMedia([gone.mediaId, gone.videoId, ...gone.photos.flatMap((photo) => [photo.mediaId, photo.videoId])].filter((id): id is string => Boolean(id)));
    } else if (report.target === "STORY") {
      const gone = await prisma.story.findUnique({
        where: { id: report.targetId },
        select: { mediaId: true, audioMediaId: true },
      });
      await prisma.story.deleteMany({ where: { id: report.targetId } });
      if (gone) await dropMedia([gone.mediaId, gone.audioMediaId].filter((id): id is string => Boolean(id)));
    } else if (report.target === "MESSAGE") {
      // ورسالةُ المجموعة بالهدف نفسه (القاعدة ٤٧٥).
      const gone =
        (await prisma.message.findUnique({ where: { id: report.targetId }, select: { mediaId: true } })) ??
        (await prisma.groupMessage.findUnique({ where: { id: report.targetId }, select: { mediaId: true } }));
      await prisma.message.deleteMany({ where: { id: report.targetId } });
      await prisma.groupMessage.deleteMany({ where: { id: report.targetId } });
      if (gone?.mediaId) await dropMedia([gone.mediaId]);
    } else if (report.target === "COMMENT") {
      await prisma.comment.deleteMany({ where: { id: report.targetId } });
    }
  }

  await prisma.report.update({
    where: { id: reportId },
    data: { state, handledAt: new Date(), handledBy: admin.id },
  });
  revalidatePath("/admin", "layout");
}

const wordInput = z.object({
  word: z.string().trim().min(2, "اكتب الكلمة").max(40),
  note: z.string().trim().max(120).optional(),
});

/**
 * الكلمة الممنوعة تُمنع بها الكتابة كلها.
 *
 * والقائمة تُقرأ من القاعدة بذاكرةٍ قصيرة (`lib/moderation.ts`)، فإضافتها
 * هنا تسري خلال دقيقة — و`forgetWords()` تُسقط الذاكرة فوراً فلا ينتظر
 * المشرف ليرى أثر ما كتب.
 */
export async function addBannedWord(_prev: AdminResult, formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const parsed = wordInput.safeParse({
    word: formData.get("word"),
    note: formData.get("note"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "كلمة غير صالحة" };

  const word = parsed.data.word.toLowerCase();
  const exists = await prisma.bannedWord.findUnique({ where: { word } });
  if (exists) return { error: "الكلمة موجودة" };

  await prisma.bannedWord.create({
    data: {
      word,
      hard: formData.get("hard") === "on",
      note: parsed.data.note || null,
    },
  });
  forgetWords();
  revalidatePath("/admin", "layout");
  return { ok: `أُضيفت «${word}»` };
}

export async function dropBannedWord(wordId: string): Promise<void> {
  await requireAdmin();
  await prisma.bannedWord.deleteMany({ where: { id: wordId } });
  forgetWords();
  revalidatePath("/admin", "layout");
}

// ───────────────────────── الصفحات العامة ─────────────────────────

const publicMessage = z.object({
  name: z.string().trim().min(2, "اكتب اسمك").max(60),
  email: z.string().trim().toLowerCase().email("بريد غير صالح").max(120),
  body: z.string().trim().min(10, "اكتب رسالتك").max(1200),
});

/**
 * رسالةٌ من الموقع بلا حساب — وسيلةُ التواصل المنشورة التي يطلبها
 * المتجران.
 *
 * وتُحفظ في القاعدة كرسائل الدعم لا تُرسل بريداً: رسالةٌ تخرج من النظام
 * لا يعرف أحدٌ أوصلت أم لا. والردّ يذهب إلى بريد صاحبها لأنّه بلا حساب
 * يقرأ فيه.
 */
export async function openPublicTicket(
  _prev: AdminResult,
  formData: FormData,
): Promise<AdminResult> {
  // سببُ التواصل من قائمةٍ مغلقة: ما لم يكن فيها لا يُكتب في القاعدة.
  const reason = String(formData.get("reason") ?? "");
  if (!CONTACT_REASONS.some((item) => item.key === reason)) return { error: "اختر سبب التواصل" };
  return sendPublicTicket(formData, reason as ContactReason);
}

/**
 * «انضمّ إلى فريق التجربة» — من ذيل الموقع. اسمٌ وبريدٌ ونوعُ الجهاز:
 * دعوةُ TestFlight تُرسَل إلى بريد آبل، ونسخةُ أندرويد التجريبية إلى بريد
 * قوقل — فالجهازُ يقول أيَّ دعوةٍ تُرسَل. ولا مرفقات.
 */
export async function joinBeta(_prev: AdminResult, formData: FormData): Promise<AdminResult> {
  const device = String(formData.get("device") ?? "");
  if (!(BETA_DEVICES as readonly string[]).includes(device)) return { error: "اختر جهازك" };
  const note = String(formData.get("body") ?? "").trim().slice(0, 600);
  const body = `الجهاز: ${device}${note ? `\n\n${note}` : ""}`;
  return sendPublicTicket(formData, "beta", body);
}

/**
 * طلبُ وظيفة من صفحة الوظائف — رسالةٌ من الموقع كرسالة الدعم، ومعها
 * `topic = careers` فلا يُخلط طلبُ عملٍ بشكوى في اللوحة، وتُقبل معه ملفّاتُ
 * PDF (سيرةٌ ذاتية أو أعمال) إلى جانب الصور.
 */
export async function applyForJob(
  _prev: AdminResult,
  formData: FormData,
): Promise<AdminResult> {
  return sendPublicTicket(formData, "careers");
}

async function sendPublicTicket(
  formData: FormData,
  topic: ContactReason | "careers" | "beta",
  body?: string,
): Promise<AdminResult> {
  const parsed = publicMessage.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    // طلبُ التجربة يُكتب متنُه هنا (الجهاز وملاحظته): لا فقرةَ يُطلب من صاحبه كتابتُها.
    body: body ?? formData.get("body"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "بيانات ناقصة" };

  // الحدُّ لكل بريدٍ يُتجاوز ببريدٍ جديد في كل مرّة؛ فمعه حدٌّ لكل عنوان.
  if (!hit(`ticket:ip:${await clientIp()}`, 5, 60 * 60_000)) return { error: TOO_MANY };

  // المرفقات تُفحص قبل أن يُكتب شيء: رسالةٌ بلا مرفقاتها نصفُ رسالة.
  const read = await readTicketFiles(formData, topic === "careers");
  if ("error" in read) return { error: read.error };

  // ثلاثُ رسائل مفتوحة من بريدٍ واحد تكفي: تكرارها يُغرق اللوحة ولا يُسرّع الردّ.
  const open = await prisma.supportTicket.count({
    where: { email: parsed.data.email, closed: false },
  });
  if (open >= 3) return { error: "عندك رسائل لم يُردّ عليها بعد — انتظر الردّ" };

  const ticket = await prisma.supportTicket.create({
    data: { name: parsed.data.name, email: parsed.data.email, body: parsed.data.body, topic },
  });
  try {
    await saveTicketFiles(ticket.id, read.files);
  } catch {
    // مرفقٌ لم يُحفظ: تُمحى الرسالة كلُّها ويُقال له أن يعيد — لا نصفَ رسالة.
    await prisma.supportTicket.delete({ where: { id: ticket.id } }).catch(() => {});
    return { error: "تعذّر رفع المرفقات — أعد المحاولة" };
  }

  // خبرٌ إلى صندوق الدعم، ومعه بريدُ صاحبه فيُردّ عليه منه مباشرةً.
  const extra = read.files.length ? `\n\n(${read.files.length} مرفق — في اللوحة)` : "";
  void tellSupport({
    from: `${TOPIC_LABEL[topic] ?? "رسالة"} — ${parsed.data.name}`,
    body: parsed.data.body + extra,
    replyTo: parsed.data.email,
  });
  revalidatePath("/admin", "layout");
  return {
    ok:
      topic === "careers"
        ? "وصلنا طلبك — نقرؤه ونردّ على بريدك إن كان مناسباً"
        : topic === "beta"
          ? "سجّلناك — تصلك الدعوة على بريدك حين تُفتح نسخةٌ تجريبية"
          : "وصلتنا رسالتك — نردّ على بريدك",
  };
}

/**
 * حذف الحساب من الموقع — شرط جوجل بلاي: طريقٌ إلى الحذف من خارج التطبيق
 * أيضاً، يبلغه من حذف التطبيق من جهازه.
 *
 * والبريد وكلمة المرور شرطٌ هنا كما في التطبيق: هذه آخر خطوة قبل فقد كل
 * شيء، فلا تُفتح بضغطةٍ من جهازٍ مفتوح. والخطأ يُردّ رسالةً في الشاشة لا
 * استثناءً يكسرها.
 */
export async function deleteAccountFromWeb(
  _prev: AdminResult,
  formData: FormData,
): Promise<AdminResult> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (formData.get("sure") !== "on") return { error: "أكّد أنّك تريد الحذف" };

  // بابٌ يقول «صحيحة» أو «غير صحيحة» لأيّ بريد عرّافُ كلماتِ مرور إن لم يُحدّ.
  const ip = await clientIp();
  if (!hit(`delete:ip:${ip}`, 5, 15 * 60_000) || !hit(`delete:mail:${email}`, 5, 60 * 60_000)) {
    return { error: TOO_MANY };
  }

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, passwordHash: true },
  });
  // رسالةٌ واحدة للحالتين حتى لا يكشف النموذج أيّ البُرد مسجَّلة.
  /*
     ومن دخل بمزوّدٍ ولا كلمةَ له لا يحذف حسابه من الموقع: يحذفه من
     التطبيق حيث جلستُه هي دليلُه — وجوجل بلاي تطلب طريقاً من خارج
     التطبيق، وهو قائمٌ لمن له كلمة.
  */
  const ok = await checkPassword(password, user?.passwordHash ?? null);
  if (!user || !ok) return { error: "البريد أو كلمة المرور غير صحيحة" };

  // ملفاته تُجمَع قبل حذفه: الصفوف تذهب بـ`Cascade`، وكائنات السحابة لا
  // تذهب معها — فتبقى بكسلاته بعد ذهاب حسابه.
  const files = await prisma.media.findMany({
    where: { ownerId: user.id },
    select: { id: true },
  });
  await dropMedia(files.map((row) => row.id));
  await prisma.user.delete({ where: { id: user.id } });

  return { ok: "حُذف حسابك وكل ما فيه." };
}

// ───────────────────────── محتوى الموقع العام ─────────────────────────

/**
 * تحرير نصوص الموقع من اللوحة.
 *
 * كل حقلٍ يُحفظ بنفسه لا الصفحةُ كلّها: نموذجٌ واحد بثلاثين حقلاً يعني
 * أنّ خطأً في حقلٍ يردّ التسعةَ والعشرين معه، وأن تعديل سطرٍ يُعيد كتابة
 * ما لم يُمسّ فيضيع تمييزُ ما تغيّر.
 *
 * **والمساواةُ للافتراضيّ حذفٌ لا كتابة**: من أعاد النصّ إلى أصله يُمحى
 * صفُّه، فيعود يتبع الكود إن تغيّر فيه لاحقاً — ولا يتجمّد على نسخةٍ
 * قديمة نُسخت إلى القاعدة بلا قصد.
 */
export async function saveSiteText(
  key: string,
  _prev: AdminResult,
  formData: FormData,
): Promise<AdminResult> {
  await requireAdmin();
  if (!(key in SITE_TEXT)) return { error: "مفتاحٌ غير معروف" };

  const value = String(formData.get("value") ?? "").trim().slice(0, 4000);
  const fallback = SITE_TEXT[key as SiteKey];

  if (!value || value === fallback) {
    await prisma.siteText.deleteMany({ where: { key } });
    revalidatePath("/", "layout");
    return { ok: "رجع الأصل" };
  }

  await prisma.siteText.upsert({
    where: { key },
    update: { value },
    create: { key, value },
  });
  revalidatePath("/", "layout");
  return { ok: "حُفظ" };
}

/**
 * صورة الرأس.
 *
 * تُخزَّن كبقية الصور في `Media` (القاعدة ١٢ و١٠١) لا ملفاً يُرفع مع
 * النشر: نسخةٌ جديدة من الموقع لا تمحو ما رفعه المشرف، ونقلُ المشروع
 * إلى خادمٍ آخر ينقلها معه.
 *
 * و١٩٢٠ بكسلاً لا ١٦٠٠: هذه صورةُ رأسٍ تُعرض بعرض الشاشة كاملاً على
 * حاسوب، فما دونها يُرى ضبابياً.
 */
export async function setSiteImage(key: string, formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const { file, width, height } = picture(formData);
  const media = await storeUpload(admin.id, file, width, height);

  const old = await prisma.siteImage.findUnique({ where: { key }, select: { mediaId: true } });
  await prisma.siteImage.upsert({
    where: { key },
    update: { mediaId: media.id },
    create: { key, mediaId: media.id },
  });
  // والقديمة تذهب بملفّها: صفٌّ يُستبدل يترك بكسلاته بلا شيء يدلّ عليها.
  if (old && old.mediaId !== media.id) await dropMedia([old.mediaId]);

  revalidatePath("/", "layout");
  revalidatePath("/admin", "layout");
}

export async function clearSiteImage(key: string): Promise<void> {
  await requireAdmin();
  const row = await prisma.siteImage.findUnique({ where: { key }, select: { mediaId: true } });
  if (!row) return;
  await prisma.siteImage.delete({ where: { key } });
  await dropMedia([row.mediaId]);
  revalidatePath("/", "layout");
  revalidatePath("/admin", "layout");
}

// ── لقطات «من داخل التطبيق» ──

const shotLabel = z.string().trim().min(1, "اكتب اسم الشاشة").max(40, "الاسم طويل");

/**
 * لقطةٌ جديدة لصفحة الهبوط. تقبل المتحرّكة (GIF أو WebP) بملفها
 * (`storeSiteShot`)، وتُضاف في آخر الصفّ.
 */
export async function addSiteShot(formData: FormData): Promise<AdminResult> {
  const admin = await requireAdmin();
  const label = shotLabel.safeParse(formData.get("label"));
  if (!label.success) return { error: label.error.issues[0]?.message ?? "اسم غير صالح" };
  const file = formData.get("image");
  if (!(file instanceof File) || file.size === 0) return { error: "ما وصلت الصورة" };

  try {
    const media = await storeSiteShot(
      admin.id,
      file,
      Number(formData.get("width") ?? 0),
      Number(formData.get("height") ?? 0),
    );
    const last = await prisma.siteShot.aggregate({ _max: { sortOrder: true } });
    await prisma.siteShot.create({
      data: { label: label.data, mediaId: media.id, sortOrder: (last._max.sortOrder ?? 0) + 1 },
    });
  } catch (problem) {
    return { error: problem instanceof Error ? problem.message : "تعذّر رفع اللقطة" };
  }
  revalidatePath("/", "layout");
  revalidatePath("/admin", "layout");
  return { ok: "أُضيفت" };
}

/** اسمُها وترتيبُها وإخفاؤها. */
export async function updateSiteShot(
  id: string,
  _prev: AdminResult,
  formData: FormData,
): Promise<AdminResult> {
  await requireAdmin();
  const label = shotLabel.safeParse(formData.get("label"));
  if (!label.success) return { error: label.error.issues[0]?.message ?? "اسم غير صالح" };
  const order = z.coerce.number().int().min(0).max(999).safeParse(formData.get("sortOrder") || 0);
  if (!order.success) return { error: "الترتيب رقمٌ من ٠ إلى ٩٩٩" };

  await prisma.siteShot.updateMany({
    where: { id },
    data: { label: label.data, sortOrder: order.data, hidden: formData.get("hidden") === "on" },
  });
  revalidatePath("/", "layout");
  revalidatePath("/admin", "layout");
  return { ok: "حُفظ" };
}

/** تبديلُ صورتها — والقديمةُ تذهب بملفّها (القاعدة ١٠٤). */
export async function replaceSiteShot(id: string, formData: FormData): Promise<AdminResult> {
  const admin = await requireAdmin();
  const file = formData.get("image");
  if (!(file instanceof File) || file.size === 0) return { error: "ما وصلت الصورة" };
  const row = await prisma.siteShot.findUnique({ where: { id }, select: { mediaId: true } });
  if (!row) return { error: "اللقطة غير موجودة" };

  try {
    const media = await storeSiteShot(
      admin.id,
      file,
      Number(formData.get("width") ?? 0),
      Number(formData.get("height") ?? 0),
    );
    await prisma.siteShot.update({ where: { id }, data: { mediaId: media.id } });
  } catch (problem) {
    return { error: problem instanceof Error ? problem.message : "تعذّر رفع اللقطة" };
  }
  await dropMedia([row.mediaId]);
  revalidatePath("/", "layout");
  revalidatePath("/admin", "layout");
  return { ok: "بُدّلت" };
}

export async function deleteSiteShot(id: string): Promise<void> {
  await requireAdmin();
  const row = await prisma.siteShot.findUnique({ where: { id }, select: { mediaId: true } });
  if (!row) return;
  // الصفُّ يذهب مع ملفّه بـ`Cascade`، والكائنُ في السحابة يُمسح بيده.
  await dropMedia([row.mediaId]);
  await prisma.siteShot.deleteMany({ where: { id } });
  revalidatePath("/", "layout");
  revalidatePath("/admin", "layout");
}

// ── روابط التواصل ──

const socialInput = z.object({
  platform: z.string().trim().min(1, "اختر المنصّة").max(30),
  url: z.string().trim().url("رابط غير صالح").max(300),
  sortOrder: z.coerce.number().int().min(0).max(999).default(0),
});

export async function createSocialLink(
  _prev: AdminResult,
  formData: FormData,
): Promise<AdminResult> {
  await requireAdmin();
  const parsed = socialInput.safeParse({
    platform: formData.get("platform"),
    url: formData.get("url"),
    sortOrder: formData.get("sortOrder") || 0,
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "بيانات غير صالحة" };

  /*
    والرابط يُفحص بروتوكولُه: `javascript:` في `href` على صفحةٍ عامّة
    يُنفَّذ في متصفّح كل زائر. و`z.url()` يقبله — يفحص الشكل لا المعنى.
  */
  const url = new URL(parsed.data.url);
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return { error: "الرابط يبدأ بـhttps" };
  }

  await prisma.socialLink.create({ data: { ...parsed.data, url: url.toString() } });
  revalidatePath("/", "layout");
  revalidatePath("/admin", "layout");
  return { ok: "أُضيف" };
}

export async function updateSocialLink(
  id: string,
  _prev: AdminResult,
  formData: FormData,
): Promise<AdminResult> {
  await requireAdmin();
  const parsed = socialInput.safeParse({
    platform: formData.get("platform"),
    url: formData.get("url"),
    sortOrder: formData.get("sortOrder") || 0,
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "بيانات غير صالحة" };

  const url = new URL(parsed.data.url);
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return { error: "الرابط يبدأ بـhttps" };
  }

  await prisma.socialLink.update({
    where: { id },
    data: {
      ...parsed.data,
      url: url.toString(),
      hidden: formData.get("hidden") === "on",
    },
  });
  revalidatePath("/", "layout");
  revalidatePath("/admin", "layout");
  return { ok: "حُفظ" };
}

export async function deleteSocialLink(id: string): Promise<void> {
  await requireAdmin();
  await prisma.socialLink.deleteMany({ where: { id } });
  revalidatePath("/", "layout");
  revalidatePath("/admin", "layout");
}

// ───────────────────────── الإيقاف المؤقّت ─────────────────────────


/**
 * إيقافٌ مؤقّت — للمشرف على المحتوى.
 *
 * والحساب يبقى كما هو: لحظاته وأصدقاؤه ورصيده. يُمنع من **الكتابة**
 * وحدها ومن إصدار جلسةٍ جديدة، وتبقى له القراءة — حظرٌ يمحو التطبيق من
 * يد صاحبه يُقرأ عطلاً لا عقوبة، ومن مُنع من النشر لا يُمنع من قراءة
 * سبب وقفه.
 *
 * وجلساتُه القائمة تُبطَل: توكنُ التجديد عمرُه ثلاثون يوماً، ولولا
 * إبطالُه لبقي الموقوف داخلاً بجلسةٍ صدرت قبل القرار.
 *
 * ولا يُوقِف المشرفُ مشرفاً ولا نفسه: الأولى تجعل الإيقاف سلاحاً بين
 * المشرفين، والثانية تُغلق اللوحة على صاحبها بزلّة.
 */
export async function suspendUser(
  userId: string,
  _prev: AdminResult,
  formData: FormData,
): Promise<AdminResult> {
  const admin = await requireModerator();
  if (userId === admin.id) return { error: "لا تُوقف نفسك" };

  const target = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, canModerate: true, memberNo: true },
  });
  if (!target) return { error: "لا يوجد هذا الحساب" };
  if (target.role === "ADMIN" || target.canModerate) return { error: "هذا مشرف" };

  const pick = SUSPEND_HOURS.find((one) => one.key === String(formData.get("hours")));
  if (!pick) return { error: "اختر المدّة" };

  const reason = String(formData.get("reason") ?? "").trim().slice(0, 200);
  const until = new Date(Date.now() + pick.hours * 3_600_000);

  await prisma.user.update({
    where: { id: userId },
    data: { suspendedUntil: until, suspendedReason: reason || null },
  });
  // الجلسات القائمة تُبطَل، وإلا بقي داخلاً بتوكنٍ صدر قبل القرار.
  await prisma.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });

  await prisma.moderationLog.create({
    data: {
      adminId: admin.id,
      action: "USER_SUSPENDED",
      targetId: userId,
      ownerId: userId,
      snippet: `${pick.label}${reason ? ` — ${reason}` : ""}`,
    },
  });

  revalidatePath("/admin", "layout");
  return { ok: `أُوقف ${pick.label}` };
}

/** رفعُ الإيقاف قبل انقضائه — ويُسجَّل كما سُجّل فرضُه. */
export async function liftSuspension(userId: string): Promise<void> {
  const admin = await requireModerator();
  await prisma.user.update({
    where: { id: userId },
    data: { suspendedUntil: null, suspendedReason: null },
  });
  await prisma.moderationLog.create({
    data: { adminId: admin.id, action: "USER_RESTORED", targetId: userId, ownerId: userId },
  });
  revalidatePath("/admin", "layout");
}

/**
 * منحُ آثار+ من اللوحة.
 *
 * بابٌ للمالك وللحالات التي لا يمرّ فيها الدفع: تعويضٌ، أو جائزة، أو
 * حسابٌ تجريبيّ لمراجعة المتجرين. والدفع الحقيقي يبقى على IAP وحده —
 * هذا ليس بديلاً عنه (`BILLING.md`).
 *
 * و**يُمدَّد ولا يُستبدَل**: من بقي له أسبوعان ومُنح شهراً صار له ستّة
 * أسابيع — منحٌ يمسح ما دُفع ثمنه يأخذ أكثر ممّا يعطي.
 *
 * و**بلا نقاط** — **بقرار المالك**: المنحُ هديّةُ الاشتراك وحده، لا رصيدُ
 * الشهر (`PLUS_COINS`). ولا يُختم `plusCreditAt`، فلا يودع الكنسُ الدوريّ
 * شيئاً بعده (`dripPlusCredit` يشترط الختم). ومن أراد نقاطاً منحها بيده.
 *
 * والمدّة قائمةٌ مغلقة (`PLUS_DAYS`) لا حقلُ أيام.
 */
export async function grantPlus(
  userId: string,
  _prev: AdminResult,
  formData: FormData,
): Promise<AdminResult> {
  const admin = await requireAdmin();

  const days = Number(String(formData.get("days") ?? ""));
  if (!isPlusDays(days)) return { error: "اختر المدّة" };

  const target = await prisma.user.findUnique({
    where: { id: userId },
    select: { plusUntil: true },
  });
  if (!target) return { error: "لا يوجد هذا الحساب" };

  // يُمدَّد من نهايته إن كان قائماً، ومن اليوم إن كان منتهياً.
  const from =
    target.plusUntil && target.plusUntil.getTime() > Date.now() ? target.plusUntil : new Date();
  const until = new Date(from.getTime() + days * 86_400_000);

  await prisma.user.update({ where: { id: userId }, data: { isPlus: true, plusUntil: until } });

  await prisma.moderationLog.create({
    data: {
      adminId: admin.id,
      action: "PLUS_GRANTED",
      targetId: userId,
      ownerId: userId,
      snippet: PLUS_LABEL[days],
    },
  });

  revalidatePath("/admin", "layout");
  return { ok: `مُنح ${PLUS_LABEL[days]}` };
}

/**
 * نهايةُ آثار+ بتاريخٍ يُكتب — **بقرار المالك**: منحٌ تكرّر بزلّة إصبع صار شهرين،
 * والتمديدُ لا يُنقص. فيُضبط اليومُ نفسه، آخرَه بتوقيت الرياض (٢٣:٥٩ +٣).
 * لا يُقبل يومٌ مضى — ذاك «أوقف الاشتراك» — ولا أبعدُ من سنتين. وبلا نقاط
 * كالمنح، ولا يمسّ هديّةً محفوظة (القاعدة ٢٣٤).
 */
export async function setPlusUntil(
  userId: string,
  _prev: AdminResult,
  formData: FormData,
): Promise<AdminResult> {
  const admin = await requireAdmin();
  const day = String(formData.get("until") ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { error: "اختر التاريخ" };
  const until = new Date(`${day}T23:59:59+03:00`);
  if (Number.isNaN(until.getTime())) return { error: "اختر التاريخ" };
  if (until.getTime() <= Date.now()) return { error: "التاريخ مضى — للإيقاف استعمل «أوقف الاشتراك»" };
  if (until.getTime() > Date.now() + 2 * 366 * 86_400_000) return { error: "أبعدُ تاريخٍ سنتان من اليوم" };

  const target = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!target) return { error: "لا يوجد هذا الحساب" };

  await prisma.user.update({ where: { id: userId }, data: { isPlus: true, plusUntil: until } });
  await prisma.moderationLog.create({
    data: { adminId: admin.id, action: "PLUS_SET", targetId: userId, ownerId: userId, snippet: `حتى ${day}` },
  });
  revalidatePath("/admin", "layout");
  return { ok: `صار مشتركاً حتى ${until.toLocaleDateString("ar-SA-u-ca-gregory", { timeZone: "Asia/Riyadh" })}` };
}

/**
 * رصيدُ النقاط يُكتب رقماً — **بقرار المالك**: لتصحيح ما أُودع خطأً. لا تنبيهَ ولا
 * إشعارَ ولا `CoinGrant` (ذاك «لأنك تستحق»)، بل سطرٌ في سجلّ الإشراف بما كان وما صار.
 */
export async function setCoins(
  userId: string,
  _prev: AdminResult,
  formData: FormData,
): Promise<AdminResult> {
  const admin = await requireAdmin();
  const coins = digits(formData.get("balance"));
  if (!Number.isInteger(coins) || coins < 0) return { error: "اكتب الرصيد رقماً، صفراً فأكثر" };
  if (coins > 10_000_000) return { error: "الرقم كبير" };

  const target = await prisma.user.findUnique({ where: { id: userId }, select: { coins: true } });
  if (!target) return { error: "لا يوجد هذا الحساب" };
  if (target.coins === coins) return { ok: "الرصيد كما هو" };

  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { coins } }),
    prisma.moderationLog.create({
      data: {
        adminId: admin.id,
        action: "COINS_SET",
        targetId: userId,
        ownerId: userId,
        snippet: `${target.coins} ← ${coins}`,
      },
    }),
  ]);
  revalidatePath("/admin", "layout");
  return { ok: `صار الرصيد ${coins.toLocaleString("ar-SA")} نقطة` };
}

/** أقصى ما يُمنح في المرّة الواحدة — زلّةُ إصبعٍ بصفرٍ زائد لا تصير مليوناً. */
const GRANT_MAX = 50_000;

function grantInput(formData: FormData): { coins: number; note: string | null } | string {
  const coins = digits(formData.get("coins"));
  if (!Number.isInteger(coins) || coins < 1) return "اكتب عدد النقاط";
  if (coins > GRANT_MAX) return `أقصى المنح ${GRANT_MAX.toLocaleString("ar-SA")} نقطة في المرّة`;
  const note = String(formData.get("note") ?? "").trim().slice(0, 80) || null;
  return { coins, note };
}

/**
 * منحُ نقاطٍ من الإدارة — **بقرار المالك** (القاعدة ١٩٨): مكافأةُ المختبرين بعد
 * كل اختبار. يُودَع الرصيد ويُكتب `CoinGrant` في معاملةٍ واحدة — فلا رصيدَ بلا
 * سجلّ يقول من أين جاء — ومنه يُشتقّ الإشعار، ويقرع الخادمُ الجرسَ مع كنسه.
 */
export async function grantCoins(
  userId: string,
  _prev: AdminResult,
  formData: FormData,
): Promise<AdminResult> {
  const admin = await requireAdmin();
  const input = grantInput(formData);
  if (typeof input === "string") return { error: input };

  const target = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!target) return { error: "لا يوجد هذا الحساب" };

  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { coins: { increment: input.coins } } }),
    prisma.coinGrant.create({ data: { userId, coins: input.coins, note: input.note, byId: admin.id } }),
    // «لأنك تستحق» سطرُ حدثٍ في صفحته (القاعدة ٢٢٤) — والعددُ نصُّه.
    prisma.moment.create({ data: { authorId: userId, kind: "COINS_GRANTED", text: String(input.coins) } }),
    prisma.moderationLog.create({
      data: {
        adminId: admin.id,
        action: "COINS_GRANTED",
        targetId: userId,
        ownerId: userId,
        snippet: `${input.coins} نقطة${input.note ? ` — ${input.note}` : ""}`,
      },
    }),
  ]);

  revalidatePath("/admin", "layout");
  return { ok: `مُنح ${input.coins.toLocaleString("ar-SA")} نقطة` };
}

/** المنحُ نفسه لكل من يحمل وسماً — المختبرون كلّهم بضغطةٍ لا واحداً واحداً. */
export async function grantCoinsToTag(_prev: AdminResult, formData: FormData): Promise<AdminResult> {
  const admin = await requireAdmin();
  const input = grantInput(formData);
  if (typeof input === "string") return { error: input };
  const tagId = String(formData.get("tagId") ?? "");
  const tag = tagId ? await prisma.tag.findUnique({ where: { id: tagId }, select: { name: true } }) : null;
  if (!tag) return { error: "اختر الوسم" };

  const people = await prisma.user.findMany({ where: { tagId }, select: { id: true } });
  if (people.length === 0) return { error: `لا أحد يحمل وسم «${tag.name}»` };
  const ids = people.map((person) => person.id);

  await prisma.$transaction([
    prisma.user.updateMany({ where: { id: { in: ids } }, data: { coins: { increment: input.coins } } }),
    prisma.coinGrant.createMany({
      data: ids.map((userId) => ({ userId, coins: input.coins, note: input.note, byId: admin.id })),
    }),
    prisma.moment.createMany({
      data: ids.map((userId) => ({ authorId: userId, kind: "COINS_GRANTED" as const, text: String(input.coins) })),
    }),
    prisma.moderationLog.create({
      data: {
        adminId: admin.id,
        action: "COINS_GRANTED",
        targetId: tagId,
        snippet: `${input.coins} نقطة لكل من يحمل «${tag.name}» (${ids.length})${input.note ? ` — ${input.note}` : ""}`,
      },
    }),
  ]);

  revalidatePath("/admin", "layout");
  return { ok: `مُنح ${input.coins.toLocaleString("ar-SA")} نقطة لـ${ids.length.toLocaleString("ar-SA")} حساب` };
}

/** نزعُه قبل انقضائه — ويُسجَّل كما سُجّل منحُه. */
export async function revokePlus(userId: string): Promise<void> {
  const admin = await requireAdmin();
  await prisma.user.update({
    where: { id: userId },
    /*
       النزعُ انتهاءٌ الآن لا إطفاءُ حقل: `plusUntil` يصير ماضياً، فيقرؤه
       الويب منتهياً في الحال (`currentUser`)، ويُكمله كنسُ الخادم
       (`endPlus`) خلال دقائق: تثبيتُ الصورة المتحرّكة، ونزعُ أصناف
       المشتركين، ونسيانُ ختم الرصيد، ونافذةُ «انتهى اشتراكك». وإطفاءُ
       `isPlus` هنا كان يُخرجه من الكنس فلا يُنهى شيءٌ من ذلك.
    */
    // والهديّةُ المحفوظة تذهب معه: النزعُ نزعٌ لا «تبدأ الهديّة الآن» (القاعدة ٢٣٤).
    data: { plusUntil: new Date(Date.now() - 1000), plusGiftDays: 0, plusGiftUntil: null },
  });
  await prisma.moderationLog.create({
    data: { adminId: admin.id, action: "PLUS_REVOKED", targetId: userId, ownerId: userId },
  });
  revalidatePath("/admin", "layout");
}

/**
 * برنامجُ الدعوات (القاعدة ٢٤٣): تفعيلٌ وإيقاف ورقمان.
 *
 * والإعلانُ للجميع يقرعه كنسُ الخادم — هذا المشروع بلا خدمة التنبيهات
 * (كجديد المتجر، القاعدة ١٧٧): التفعيلُ يترك `announcedAt` فارغاً فيُعلَن
 * مرّةً، والإيقافُ يمسحه فيُعلَن ثانيةً إن فُعّل.
 */
const invitesInput = z.object({
  enabled: z.boolean(),
  every: z.coerce.number().int().min(1, "عدد المدعوّين ١ فأكثر").max(1000),
  coins: z.coerce.number().int().min(1, "النقاط ١ فأكثر").max(50_000),
});

export async function saveInvites(_prev: AdminResult, formData: FormData): Promise<AdminResult> {
  await requireAdmin("store");
  const parsed = invitesInput.safeParse({
    enabled: formData.get("enabled") === "on",
    every: formData.get("every"),
    coins: formData.get("coins"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "بيانات غير صالحة" };

  const before = await prisma.inviteProgram.findUnique({ where: { id: "main" } });
  const { enabled, every, coins } = parsed.data;
  await prisma.inviteProgram.upsert({
    where: { id: "main" },
    create: { id: "main", enabled, every, coins, announcedAt: null },
    update: { enabled, every, coins, ...(enabled ? {} : { announcedAt: null }) },
  });

  revalidatePath("/admin", "layout");
  if (enabled && !before?.enabled) return { ok: "فُعّل البرنامج — يصل التنبيه للجميع خلال دقائق" };
  if (!enabled && before?.enabled) return { ok: "أُوقف البرنامج" };
  return { ok: "حُفظ" };
}


// ───────────────────────────── العضويّات المحذوفة (القاعدة ٢٥٢) ─────────────────────────────

/**
 * أرقامُ العضويّة التي لا صاحبَ لها اليوم — حُذف حسابُها. الرقمُ لا يُعاد
 * تلقائياً (القاعدة ١٥)، فهذه القائمةُ وحدها تعرفها: من ١ إلى أبعد ما بلغته
 * المتسلسلة، ما ليس عليه حساب. وتُقرأ من القاعدة لا من سجلٍّ يُكتب عند الحذف:
 * ما حُذف قبل هذا الباب يظهر فيها كذلك.
 */
export async function vacantMembers(): Promise<number[]> {
  await requireOwner();
  const rows = await prisma.$queryRaw<{ n: number }[]>`
    WITH top AS (
      SELECT GREATEST(
        COALESCE((SELECT MAX("memberNo") FROM "User"), 0),
        COALESCE((SELECT last_value FROM "User_memberNo_seq"), 0)
      ) AS m
    )
    SELECT n::int AS n FROM top, generate_series(1, top.m) AS n
    WHERE NOT EXISTS (SELECT 1 FROM "User" u WHERE u."memberNo" = n)
    ORDER BY n
    LIMIT 500`;
  return rows.map((row) => Number(row.n));
}

const restoreInput = z.object({
  name: z.string().trim().min(1, "اكتب الاسم").max(40),
  email: z.string().trim().toLowerCase().email("البريد غير صحيح"),
  password: z.string().min(8, "كلمة المرور ثمانية أحرف على الأقل").max(128),
});

/**
 * حسابٌ جديد على رقمٍ محذوف — **للمالك وحده**، كمنح الصلاحيات: الرقمُ الصغير
 * يُعطى ولا يُؤخذ. يُكتب الرقمُ صراحةً فلا تمسّه المتسلسلة، وقيدُ الفرادة
 * يحرسه إن أخذه أحدٌ بين العرض والحفظ. والبريدُ مؤكَّد — المالك كتبه بيده —
 * وأوّلُ لحظةٍ «انضم» كبقيّة أبواب الإنشاء (القاعدة ١٤٨).
 */
export async function restoreMember(memberNo: number, _prev: AdminResult, formData: FormData): Promise<AdminResult> {
  await requireOwner();
  if (!Number.isInteger(memberNo) || memberNo < 1) return { error: "رقم غير صالح" };
  const parsed = restoreInput.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "تحقّق من الحقول" };
  const { name, email, password } = parsed.data;

  const [taken, used] = await Promise.all([
    prisma.user.findUnique({ where: { memberNo }, select: { id: true } }),
    prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true } }),
  ]);
  if (taken) return { error: `العضوية ${memberNo} صار لها صاحب` };
  if (used) return { error: "هذا البريد مسجّل على حسابٍ آخر" };

  try {
    await prisma.user.create({
      data: {
        memberNo,
        name,
        email,
        passwordHash: await hashPassword(password),
        emailVerifiedAt: new Date(),
        moments: { create: { kind: "JOINED" } },
      },
    });
  } catch {
    return { error: "تعذّر الإنشاء — ربما أُخذ الرقم أو البريد للتوّ" };
  }
  revalidatePath("/admin", "layout");
  return { ok: `أُنشئت العضوية ${memberNo}` };
}

// ───────────────────────────── الملصقات ─────────────────────────────

/**
 * مجموعاتُ الملصقات (القاعدة ٢٩١): تُضاف وتُسمّى وتُرتَّب وتُخفى، ويُرفع داخلها
 * ملصقاتُها. بدرجة المتجر — بضاعةُ آثار+ كالإطارات.
 */
/**
 * سعرُ المجموعة بالنقاط (القاعدة ٢٩٤): فارغٌ أو صفرٌ = مع آثار+. والأرقامُ العربيّة-الهنديّة
 * تُحوَّل كبقيّة اللوحة، وأقصاه ١٠٠٬٠٠٠.
 */
function readPackPrice(formData: FormData): number {
  const raw = String(formData.get("priceCoins") ?? "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  const n = Math.round(Number(raw || "0"));
  return Number.isFinite(n) ? Math.max(0, Math.min(100_000, n)) : 0;
}

export async function createStickerPack(_prev: AdminResult, formData: FormData): Promise<AdminResult> {
  await requireAdmin("store");
  const name = String(formData.get("name") ?? "").trim().slice(0, 40);
  if (!name) return { error: "اكتب اسم المجموعة" };
  const last = await prisma.stickerPack.aggregate({ _max: { sortOrder: true } });
  await prisma.stickerPack.create({ data: { name, priceCoins: readPackPrice(formData), sortOrder: (last._max.sortOrder ?? 0) + 1 } });
  revalidatePath("/admin", "layout");
  return { ok: "أُضيفت المجموعة" };
}

export async function updateStickerPack(packId: string, _prev: AdminResult, formData: FormData): Promise<AdminResult> {
  await requireAdmin("store");
  const name = String(formData.get("name") ?? "").trim().slice(0, 40);
  if (!name) return { error: "اكتب اسم المجموعة" };
  const order = Number(String(formData.get("sortOrder") ?? "0").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))));
  // الترتيبُ عددٌ صحيح في مدى العمود، والمجموعةُ المحذوفةُ رسالةٌ لا استثناء (القاعدة ٣١).
  const sortOrder = Number.isFinite(order) ? Math.max(-9999, Math.min(9999, Math.round(order))) : 0;
  const saved = await prisma.stickerPack.updateMany({
    where: { id: packId },
    data: { name, sortOrder, priceCoins: readPackPrice(formData), hidden: formData.get("hidden") === "on" },
  });
  if (saved.count === 0) return { error: "المجموعة غير موجودة" };
  revalidatePath("/admin", "layout");
  return { ok: "تمّ الحفظ" };
}

/** حذفُ المجموعة يذهب بملصقاتها وبكسلاتها (القاعدة ١٠٤)، وما أُرسل منها يبقى «ملصق» نصّاً. */
export async function deleteStickerPack(packId: string): Promise<void> {
  await requireAdmin("store");
  // مجموعةٌ اشتراها أحدٌ تُخفى ولا تُحذف (القاعدة ٢٩٤): الحذفُ يأخذ ما دُفع ثمنه معه.
  if (await prisma.stickerPurchase.count({ where: { packId } })) return;
  const stickers = await prisma.sticker.findMany({ where: { packId }, select: { mediaId: true } });
  await prisma.stickerPack.delete({ where: { id: packId } });
  if (stickers.length) await dropMedia(stickers.map((sticker) => sticker.mediaId));
  revalidatePath("/admin", "layout");
}

/** ملصقٌ واحد في المجموعة — يردّ نصَّ الخطأ لا يرميه (القاعدة ٩٠): الرفعُ دفعةُ ملفّات. */
export async function addSticker(packId: string, formData: FormData): Promise<AdminResult> {
  const admin = await requireAdmin("store");
  try {
    const { file, width, height } = picture(formData);
    const pack = await prisma.stickerPack.findUnique({ where: { id: packId }, select: { id: true } });
    if (!pack) return { error: "المجموعة غير موجودة" };
    const media = await storeSticker(admin.id, file, width, height);
    const last = await prisma.sticker.aggregate({ where: { packId }, _max: { sortOrder: true } });
    await prisma.sticker.create({ data: { packId, mediaId: media.id, sortOrder: (last._max.sortOrder ?? 0) + 1 } });
  } catch (error) {
    return { error: (error as Error).message };
  }
  revalidatePath("/admin", "layout");
  return { ok: "أُضيف" };
}

export async function deleteSticker(stickerId: string): Promise<void> {
  await requireAdmin("store");
  const sticker = await prisma.sticker.findUnique({ where: { id: stickerId }, select: { mediaId: true } });
  if (!sticker) return;
  // الصفُّ يذهب مع ملفّه (`Cascade` من جهة الملف)، والبكسلاتُ معه.
  await dropMedia([sticker.mediaId]);
  revalidatePath("/admin", "layout");
}

/** تقديمُ ملصقٍ درجةً أو تأخيرُه داخل مجموعته. */
export async function moveSticker(stickerId: string, step: number): Promise<void> {
  await requireAdmin("store");
  if (!Number.isFinite(step) || step === 0) return;
  const sticker = await prisma.sticker.findUnique({ where: { id: stickerId }, select: { packId: true } });
  if (!sticker) return;
  const all = await prisma.sticker.findMany({
    where: { packId: sticker.packId },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: { id: true },
  });
  const from = all.findIndex((row) => row.id === stickerId);
  const to = Math.max(0, Math.min(all.length - 1, from + Math.sign(step)));
  if (from === to) return;
  const [moved] = all.splice(from, 1);
  all.splice(to, 0, moved);
  await prisma.$transaction(all.map((row, index) => prisma.sticker.update({ where: { id: row.id }, data: { sortOrder: index } })));
  revalidatePath("/admin", "layout");
}

// ───────────────────────────── المناسبات الوطنيّة ─────────────────────────────

const HIJRI_MONTHS_COUNT = 12;

/** يومُ المناسبة وشهرُها بتقويمها — الهجريُّ ٣٠ يوماً أقصى، والميلاديُّ بأيّام شهره. */
function readOccasion(formData: FormData): { error: string } | {
  name: string; greeting: string | null; country: string; calendar: "GREGORIAN" | "HIJRI"; religious: boolean; month: number; day: number;
} {
  const digits = (value: FormDataEntryValue | null) =>
    Number(String(value ?? "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))));
  const name = String(formData.get("name") ?? "").trim().slice(0, 60);
  const greeting = String(formData.get("greeting") ?? "").trim().slice(0, 120) || null;
  const country = String(formData.get("country") ?? "SA");
  const calendar = formData.get("calendar") === "HIJRI" ? "HIJRI" : "GREGORIAN";
  const month = digits(formData.get("month"));
  const day = digits(formData.get("day"));
  if (!name) return { error: "اكتب اسم المناسبة" };
  if (country !== ALL_COUNTRIES && !COUNTRIES.some((row) => row.code === country)) return { error: "الدولة غير معروفة" };
  if (!Number.isInteger(month) || month < 1 || month > HIJRI_MONTHS_COUNT) return { error: "الشهر من ١ إلى ١٢" };
  const most = calendar === "HIJRI" ? 30 : new Date(Date.UTC(2024, month, 0)).getUTCDate();
  if (!Number.isInteger(day) || day < 1 || day > most) return { error: `اليوم من ١ إلى ${most}` };
  const religious = formData.get("religious") === "1";
  return { name, greeting, country, calendar, religious, month, day };
}

/** المناسباتُ الوطنيّة (القاعدة ٢٩٢) — بدرجة اللوحة كاملةً. */
export async function createNationalDay(_prev: AdminResult, formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const input = readOccasion(formData);
  if ("error" in input) return input;
  await prisma.nationalDay.create({ data: input });
  revalidatePath("/admin", "layout");
  return { ok: "أُضيفت المناسبة" };
}

export async function updateNationalDay(id: string, _prev: AdminResult, formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const input = readOccasion(formData);
  if ("error" in input) return input;
  const saved = await prisma.nationalDay.updateMany({ where: { id }, data: { ...input, hidden: formData.get("hidden") === "on" } });
  if (saved.count === 0) return { error: "المناسبة غير موجودة" };
  revalidatePath("/admin", "layout");
  return { ok: "تمّ الحفظ" };
}

export async function deleteNationalDay(id: string): Promise<void> {
  await requireAdmin();
  await prisma.nationalDay.deleteMany({ where: { id } });
  revalidatePath("/admin", "layout");
}

// ───────────────────────────── الاهتمامات ─────────────────────────────

/**
 * تصنيفاتُ الاهتمامات وبنودُها (القاعدة ٣٧٥) — بدرجة اللوحة كاملةً. المعرّفُ يُولَّد
 * مرّةً ولا يتغيّر: يُحفظ في `User.interests`، فالاسمُ وحده يُعدَّل. وحذفُ بندٍ يُبقي
 * معرّفَه في مصفوفات أصحابه ويُتجاهل عند القراءة. والخادمُ يقرأ القائمةَ كلَّ دقيقة.
 */
const interestId = () => Math.random().toString(36).slice(2, 8);
const orderOf = (formData: FormData) => {
  const n = Number(String(formData.get("sortOrder") ?? "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))));
  return Number.isInteger(n) && n >= 0 && n < 10000 ? n : null;
};
function readGroup(formData: FormData): { error: string } | { emoji: string; label: string } {
  const emoji = String(formData.get("emoji") ?? "").trim();
  const label = String(formData.get("label") ?? "").trim();
  if (!label || label.length > 40) return { error: "اسم التصنيف من ١ إلى ٤٠ حرفاً" };
  if (!emoji || [...emoji].length > 4) return { error: "اكتب إيموجي واحداً للتصنيف" };
  return { emoji, label };
}
function readInterestLabel(formData: FormData): { error: string } | { label: string } {
  const label = String(formData.get("label") ?? "").trim();
  if (!label || label.length > 40) return { error: "اسم الاهتمام من ١ إلى ٤٠ حرفاً" };
  return { label };
}

export async function createInterestGroup(_prev: AdminResult, formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const input = readGroup(formData);
  if ("error" in input) return input;
  const last = await prisma.interestGroup.aggregate({ _max: { sortOrder: true } });
  await prisma.interestGroup.create({ data: { id: `g${interestId()}`, ...input, sortOrder: (last._max.sortOrder ?? -1) + 1 } });
  revalidatePath("/admin", "layout");
  return { ok: "أُضيف التصنيف — أضف إليه اهتماماته، فالتصنيفُ الفارغ لا يظهر في التطبيق" };
}

export async function updateInterestGroup(id: string, _prev: AdminResult, formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const input = readGroup(formData);
  if ("error" in input) return input;
  const sortOrder = orderOf(formData);
  const saved = await prisma.interestGroup.updateMany({ where: { id }, data: { ...input, ...(sortOrder === null ? {} : { sortOrder }) } });
  if (saved.count === 0) return { error: "التصنيف غير موجود" };
  revalidatePath("/admin", "layout");
  return { ok: "تمّ الحفظ" };
}

/** حذفُ التصنيف يحذف اهتماماته معه. ولا يُحذف الأخير: قائمةٌ فارغة تعيد التطبيقَ إلى المكتوبة في الكود. */
export async function deleteInterestGroup(id: string, _prev: AdminResult, _formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  if ((await prisma.interestGroup.count()) <= 1) return { error: "لا يُحذف آخر تصنيف" };
  const gone = await prisma.interestGroup.deleteMany({ where: { id } });
  if (gone.count === 0) return { error: "التصنيف غير موجود" };
  revalidatePath("/admin", "layout");
  return { ok: "حُذف التصنيف واهتماماته" };
}

export async function createInterest(groupId: string, _prev: AdminResult, formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const input = readInterestLabel(formData);
  if ("error" in input) return input;
  const group = await prisma.interestGroup.findUnique({ where: { id: groupId }, select: { id: true } });
  if (!group) return { error: "التصنيف غير موجود" };
  const last = await prisma.interest.aggregate({ where: { groupId }, _max: { sortOrder: true } });
  await prisma.interest.create({ data: { id: `${groupId}.${interestId()}`, groupId, ...input, sortOrder: (last._max.sortOrder ?? -1) + 1 } });
  revalidatePath("/admin", "layout");
  return { ok: "أُضيف الاهتمام" };
}

export async function updateInterest(id: string, _prev: AdminResult, formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const input = readInterestLabel(formData);
  if ("error" in input) return input;
  const sortOrder = orderOf(formData);
  const groupId = String(formData.get("groupId") ?? "");
  if (groupId && !(await prisma.interestGroup.findUnique({ where: { id: groupId }, select: { id: true } }))) {
    return { error: "التصنيف غير موجود" };
  }
  const saved = await prisma.interest.updateMany({
    where: { id },
    data: { ...input, ...(sortOrder === null ? {} : { sortOrder }), ...(groupId ? { groupId } : {}) },
  });
  if (saved.count === 0) return { error: "الاهتمام غير موجود" };
  revalidatePath("/admin", "layout");
  return { ok: "تمّ الحفظ" };
}

export async function deleteInterest(id: string, _prev: AdminResult, _formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const gone = await prisma.interest.deleteMany({ where: { id } });
  if (gone.count === 0) return { error: "الاهتمام غير موجود" };
  revalidatePath("/admin", "layout");
  return { ok: "حُذف الاهتمام" };
}

// ───────────────────────────── تنبيهاتُ المشرف ─────────────────────────────

/**
 * تنبيهٌ لكلّ مستخدم (القاعدة ٣٦٣): عنوانٌ ونصٌّ في التنبيه، وبطاقةٌ تُفتح بضغطه
 * بصورةٍ وعبارةٍ ونصّ. يُكتب صفّاً هنا ويرسله كنسُ الخادم خلال دقيقة — اللوحةُ
 * مشروعٌ بلا خدمة تنبيهات. ويردّ رسالةً لا استثناء (القاعدة ٣١).
 */
export async function sendBroadcast(formData: FormData): Promise<{ ok?: string; error?: string }> {
  const admin = await requireAdmin();
  const text = (key: string, max: number) => String(formData.get(key) ?? "").trim().slice(0, max);
  const title = text("title", 60);
  const body = text("body", 180);
  const cardTitle = text("cardTitle", 80);
  const cardBody = text("cardBody", 600);
  if (!title || !body) return { error: "اكتب عنوان التنبيه ونصّه" };
  if (!cardTitle || !cardBody) return { error: "اكتب عبارة النافذة ونصّها" };

  // «عرض التفاصيل» (القاعدة ٣٩٠): رابطُ لحظةٍ أو معرّفُها، اختياريّ. يُقرأ المعرّفُ
  // من آخر الرابط (`/m/<id>` أو `/app/m/<id>`) ويُتحقَّق من اللحظة قبل الحفظ.
  let momentId: string | null = null;
  // وزرُّ النافذة شاشةٌ من قائمةٍ مغلقة (القاعدة ٤٠٨) أو لحظة — واحدٌ لا الاثنان.
  const target = text("target", 12);
  const screen = ["plus", "coins", "store"].includes(target) ? target : null;
  const link = target === "moment" ? text("momentLink", 300) : "";
  if (target === "moment" && !link) return { error: "الصق رابط اللحظة أو اختر زرّاً آخر" };
  // ومقالُ المدونة (القاعدة ٤٩٠) يُحفظ بمعرّفه لا برابطه: الرابطُ يتغيّر بتعديل المقال.
  let article: string | null = null;
  if (target === "article") {
    const articleId = text("articleId", 40);
    const post = articleId
      ? await prisma.blogPost.findFirst({ where: { id: articleId, published: true }, select: { id: true } })
      : null;
    if (!post) return { error: "اختر مقالاً منشوراً أو زرّاً آخر" };
    article = `blog:${post.id}`;
  }
  if (link) {
    const found = link.match(/\/m\/([a-z0-9]{20,40})/i)?.[1] ?? (/^[a-z0-9]{20,40}$/i.test(link) ? link : null);
    if (!found) return { error: "رابط اللحظة غير صالح — انسخه من «مشاركة» اللحظة أو من صفحتها" };
    const moment = await prisma.moment.findUnique({ where: { id: found }, select: { id: true } });
    if (!moment) return { error: "اللحظة غير موجودة" };
    momentId = moment.id;
  }

  // وتنبيهان في دقيقةٍ زلّةُ إصبع لا قرار: كلُّ إرسالٍ يصل إلى كلّ جوّال.
  const last = await prisma.broadcast.findFirst({ orderBy: { createdAt: "desc" }, select: { createdAt: true } });
  if (last && Date.now() - last.createdAt.getTime() < 60_000) return { error: "أُرسل تنبيهٌ قبل أقلّ من دقيقة — انتظر قليلاً" };

  let mediaId: string | null = null;
  const file = formData.get("image");
  if (file instanceof File && file.size > 0) {
    try {
      const { width, height } = picture(formData);
      mediaId = (await storeUpload(admin.id, file, width, height)).id;
    } catch (error) {
      return { error: error instanceof Error ? error.message : "تعذّر رفع الصورة" };
    }
  }

  await prisma.broadcast.create({ data: { title, body, cardTitle, cardBody, mediaId, momentId, link: article ?? screen, createdById: admin.id } });
  revalidatePath("/admin", "layout");
  return { ok: "سيُرسل خلال دقيقة" };
}

/**
 * حذفُ تنبيهٍ من القائمة (القاعدة ٣٩٠) — كي لا تتراكم. ما وصل إلى الأجهزة لا
 * يُسحب، لكنّ بطاقته تُردّ «غير موجود» بعده، وصورتُه تذهب ببكسلاتها (القاعدة ١٠٤).
 * والحذفُ قبل الإرسال يُلغيه: الكنسُ لا يجد الصفّ.
 */
export async function deleteBroadcast(id: string): Promise<{ ok?: string; error?: string }> {
  await requireAdmin();
  const row = await prisma.broadcast.findUnique({ where: { id }, select: { mediaId: true } });
  if (!row) return { error: "التنبيه غير موجود" };
  await prisma.broadcast.delete({ where: { id } });
  if (row.mediaId) await dropMedia([row.mediaId]).catch(() => {});
  revalidatePath("/admin", "layout");
  return { ok: "حُذف التنبيه" };
}

// ───────────────────────── حلولُ مشاكل الحساب ─────────────────────────

/**
 * ما يُحلّ من مشاكل الحساب من صفحته في اللوحة (القاعدة ٤٣٦): المشكلةُ تُقرأ ومعها بابُ حلّها،
 * لا قائمةٌ تُقال ثمّ لا يُفعل بها شيء. لمن له اللوحة كلّها، وكلُّ فعلٍ يفحص الدورَ بنفسه.
 * - `verify`: البريد مؤكَّد — المشرفُ رأى أنّه لصاحبه (رسالةٌ لم تصله).
 * - `sendVerify` و`sendReset`: رسالةُ تأكيدٍ أو إعادةِ ضبطٍ تخرج إلى بريده — الرابطُ معها لا يراه المشرف.
 * - `endSessions`: جلساتُه كلُّها تُبطَل — جهازٌ فُقد أو حسابٌ يُشكّ أنّ غيرَه فيه.
 * - `unsuspend`: يُرفع الإيقاف.
 */
export async function fixAccount(userId: string, _prev: AdminResult, formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const what = String(formData.get("do") ?? "");
  const person = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, email: true, emailVerifiedAt: true },
  });
  if (!person) return { error: "الحساب غير موجود" };

  const mailToken = async (kind: "VERIFY" | "RESET") => {
    const { createHash, randomBytes } = await import("node:crypto");
    const token = randomBytes(32).toString("base64url");
    await prisma.emailToken.create({
      data: {
        userId,
        kind,
        tokenHash: createHash("sha256").update(token).digest("hex"),
        expiresAt: new Date(Date.now() + (kind === "RESET" ? 3600_000 : 86_400_000)),
      },
    });
    return token;
  };
  const { SITE_URL } = await import("@/lib/site-url");
  const { escapeHtml, letterHtml, sendMail } = await import("@/lib/mail");

  try {
    if (what === "verify") {
      if (!person.email) return { error: "لا بريد على الحساب" };
      await prisma.user.update({ where: { id: userId }, data: { emailVerifiedAt: new Date() } });
      revalidatePath("/admin", "layout");
      return { ok: "صار البريد مؤكَّداً" };
    }
    if (what === "sendVerify" || what === "sendReset") {
      if (!person.email) return { error: "لا بريد على الحساب" };
      if (!SITE_URL) return { error: "SITE_URL غير مضبوط — لا رابط يُرسل" };
      const reset = what === "sendReset";
      const token = await mailToken(reset ? "RESET" : "VERIFY");
      const url = `${SITE_URL}/app/${reset ? "reset" : "verify"}?token=${token}`;
      const name = escapeHtml(person.name);
      const sent = await sendMail({
        to: person.email,
        subject: reset ? "إعادة ضبط كلمة مرورك في آثار" : "أكّد بريدك في آثار",
        text: `${person.name} — ${reset ? "اضبط كلمة مرورك" : "أكّد بريدك"} من هذا الرابط: ${url}`,
        html: letterHtml({
          title: reset ? "إعادة ضبط كلمة المرور" : `أهلاً ${name}`,
          intro: reset
            ? `${name}، أرسلها لك فريقُ آثار بطلبك. اضغط الزرّ لتختار كلمة مرورٍ جديدة — الرابط يعمل ساعةً واحدة ومرّةً واحدة.`
            : "أرسلها لك فريقُ آثار: أكّد أنّ هذا عنوانك حتى نستطيع أن نصل إليك إن نسيتَ كلمة مرورك. الرابط يعمل يوماً واحداً.",
          button: reset ? "اضبط كلمة المرور" : "أكّد بريدي",
          url,
          note: "إن لم تطلب هذا، تجاهل الرسالة ولا يتغيّر شيء.",
        }),
      });
      return sent ? { ok: `أُرسلت إلى ${person.email}` } : { error: "لم تخرج الرسالة — راجع إعداد البريد" };
    }
    if (what === "endSessions") {
      const done = await prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
        data: { revokedAt: new Date() },
      });
      revalidatePath("/admin", "layout");
      return { ok: `أُبطلت ${done.count} جلسة — يدخل من جديد` };
    }
    if (what === "unsuspend") {
      await prisma.user.update({ where: { id: userId }, data: { suspendedUntil: null, suspendedReason: null } });
      revalidatePath("/admin", "layout");
      return { ok: "رُفع الإيقاف" };
    }
  } catch {
    return { error: "تعذّر التنفيذ" };
  }
  return { error: "فعلٌ غير معروف" };
}

// ───────────────────────────── ملفُّ الحساب بيد المشرف ─────────────────────────────

/**
 * صورةٌ أو غلافٌ أو اسمٌ مخالف يُزال من اللوحة (القاعدة ٤٥٩): كان المشرف يرى المخالفة
 * ولا يملك إلّا الإيقاف. لمن يدير الحسابات (المالك وممنوحُ اللوحة كلّها) ولمن يملك
 * الإشراف — والدرجةُ من الصفّ لا من الجلسة. وحسابُ المالك لا يمسّه غيرُه.
 *
 * الصورةُ والغلافُ يُستبدلان بصورة «مخالفة» (`storeModerated`) — **بقرار المالك**: فراغٌ لا يقول
 * لصاحبه لماذا ذهبت صورتُه. والمخالفُ يذهب ملفُّه ببكسلاته (القاعدة ١٠٤). وكلُّ تغييرٍ
 * سطرٌ في السجلّ بما كان قبله — فيُعرف ما أُزيل ومن أزاله.
 */
export async function moderateProfile(userId: string, _prev: AdminResult, formData: FormData): Promise<AdminResult> {
  const actor = await requirePanel();
  const me = await prisma.user.findUnique({
    where: { id: actor.id },
    select: { role: true, adminScope: true, canModerate: true },
  });
  const owner = me?.role === "ADMIN";
  if (!owner && me?.adminScope !== "ALL" && !me?.canModerate) return { error: "هذا للمشرفين" };

  const person = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, name: true, handle: true, bio: true, avatarMediaId: true, coverMediaId: true },
  });
  if (!person) return { error: "الحساب غير موجود" };
  if (person.role === "ADMIN" && !owner) return { error: "حساب المالك لا يُعدَّل من هنا" };

  const log = (action: string, snippet: string | null) =>
    prisma.moderationLog.create({ data: { adminId: actor.id, action, targetId: userId, ownerId: userId, snippet } });
  const what = String(formData.get("do") ?? "");

  if (what === "avatar") {
    if (!person.avatarMediaId) return { error: "لا صورة عرض" };
    const swap = await storeModerated(userId, "avatar").catch(() => null);
    await prisma.user.update({ where: { id: userId }, data: { avatarMediaId: swap?.id ?? null } });
    await dropMedia([person.avatarMediaId]).catch(() => {});
    await log("AVATAR_REMOVED", null);
  } else if (what === "cover") {
    if (!person.coverMediaId) return { error: "لا غلاف" };
    const swap = await storeModerated(userId, "cover").catch(() => null);
    await prisma.user.update({
      where: { id: userId },
      data: { coverMediaId: swap?.id ?? null, coverItemId: null, coverX: 50, coverY: 50, coverZoom: 100 },
    });
    await dropMedia([person.coverMediaId]).catch(() => {});
    await log("COVER_REMOVED", null);
  } else if (what === "name") {
    const name = String(formData.get("name") ?? "").trim();
    if (!name) return { error: "اكتب اسماً" };
    if (name.length > 40) return { error: "الاسم أطول من ٤٠ حرفاً" };
    if (name === person.name) return { error: "الاسم كما هو" };
    await prisma.user.update({ where: { id: userId }, data: { name } });
    await log("NAME_CHANGED", person.name);
  } else if (what === "handle") {
    const handle = String(formData.get("handle") ?? "").trim().replace(/^@/, "").toLowerCase();
    if (handle && !/^[a-z0-9_]{3,20}$/.test(handle)) {
      return { error: "المعرّف حروفٌ إنجليزيّة صغيرة وأرقام و_ من ٣ إلى ٢٠ — أو اتركه فارغاً لإزالته" };
    }
    if ((handle || null) === person.handle) return { error: "المعرّف كما هو" };
    if (handle) {
      const taken = await prisma.user.findFirst({ where: { handle, id: { not: userId } }, select: { id: true } });
      if (taken) return { error: "المعرّف محجوز لحسابٍ آخر" };
    }
    await prisma.user.update({ where: { id: userId }, data: { handle: handle || null } });
    await log(handle ? "HANDLE_CHANGED" : "HANDLE_REMOVED", person.handle);
  } else if (what === "bio") {
    if (!person.bio) return { error: "لا نبذة" };
    await prisma.user.update({ where: { id: userId }, data: { bio: null } });
    await log("BIO_REMOVED", person.bio.slice(0, 200));
  } else {
    return { error: "إجراءٌ غير معروف" };
  }

  revalidatePath("/admin", "layout");
  return { ok: "تمّ" };
}

/**
 * بحثُ سطر الأوامر في اللوحة (القاعدة ٤٧٧): حساباتٌ برقم العضوية تماماً أو بالمعرّف أو بجزءٍ
 * من الاسم والبريد، وأصنافُ المتجر بجزءٍ من اسمها. قراءةٌ لا فعل — كلُّ نتيجةٍ بابٌ إلى صفحتها
 * حيث يُفعل ما يُفعل بإجراءاته ودرجته. والحساباتُ لمن له اللوحة كلّها، والأصنافُ لممنوح المتجر.
 */
export async function adminFind(raw: string): Promise<{
  people: { id: string; memberNo: number; name: string; email: string | null; isPlus: boolean }[];
  items: { id: string; name: string; kind: string; hidden: boolean }[];
}> {
  const user = await requirePanel();
  const row = await prisma.user.findUnique({ where: { id: user.id }, select: { role: true, adminScope: true } });
  const all = row?.role === "ADMIN" || row?.adminScope === "ALL";
  const store = all || row?.adminScope === "STORE";
  const text = raw.trim().slice(0, 60);
  if (!text || (!all && !store)) return { people: [], items: [] };

  const latin = text.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  const number = /^\d+$/.test(latin) ? Number(latin) : null;
  const handle = text.replace(/^@/, "").toLowerCase();

  const [people, items] = await Promise.all([
    all
      ? prisma.user.findMany({
          where: number
            ? { memberNo: number }
            : {
                OR: [
                  { name: { contains: text, mode: "insensitive" } },
                  { email: { contains: text, mode: "insensitive" } },
                  { handle: { equals: handle } },
                ],
              },
          orderBy: { memberNo: "asc" },
          take: 6,
          select: { id: true, memberNo: true, name: true, email: true, isPlus: true },
        })
      : Promise.resolve([]),
    store && !number
      ? prisma.storeItem.findMany({
          where: { name: { contains: text, mode: "insensitive" } },
          orderBy: { sortOrder: "asc" },
          take: 6,
          select: { id: true, name: true, kind: true, hidden: true },
        })
      : Promise.resolve([]),
  ]);
  return { people, items };
}

/**
 * تشارمٌ حصريٌّ لوسم (القاعدة ٤٧٩): يُختار الوسم أو «لا أحد». الحصريُّ يخرج من المتجر —
 * لا يُشترى ولا يُهدى — ويلبسه حاملُ الوسم من إكسسواراته، ومن رآه على صورةٍ قيل له لمن هو.
 */
export async function setItemExclusiveTag(itemId: string, _prev: AdminResult, formData: FormData): Promise<AdminResult> {
  await requireAdmin("store");
  const item = await prisma.storeItem.findUnique({ where: { id: itemId }, select: { kind: true, announcedAt: true } });
  if (!item) return { error: "الصنف غير موجود" };
  if (item.kind !== "CHARM") return { error: "الحصريُّ للتشارمز وحدها" };
  const raw = String(formData.get("tagId") ?? "");
  const tag = raw ? await prisma.tag.findUnique({ where: { id: raw }, select: { id: true, name: true } }) : null;
  if (raw && !tag) return { error: "الوسم غير موجود" };
  /*
    الحصريُّ لا جرسَ له ولا بطاقةَ إعلان (القاعدة ٤٧٩): يُختم إعلانُه فلا يلتقطه الكنس — ولا
    بعد أن يعود يُباع: صنفٌ قديمٌ يقرع جرسَ «جديد» كذبٌ — وتُطفأ بطاقتُه.
  */
  await prisma.storeItem.update({
    where: { id: itemId },
    data: tag
      ? { exclusiveTagId: tag.id, announcedAt: item.announcedAt ?? new Date(), promoAt: null }
      : { exclusiveTagId: null, announcedAt: item.announcedAt ?? new Date() },
  });
  revalidatePath("/admin", "layout");
  return { ok: tag ? `صار حصرياً لوسم «${tag.name}»` : "عاد يُباع في المتجر" };
}

// ───────────────────────── المودات (القاعدة ٤٨٤) ─────────────────────────

function readMood(
  formData: FormData,
): { error: string } | { emoji: string; name: string; color: string; sortOrder: number | null; hidden: boolean } {
  const emoji = String(formData.get("emoji") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const color = String(formData.get("color") ?? "").trim();
  if (!name || name.length > 24) return { error: "اسم المود من ١ إلى ٢٤ حرفاً" };
  if (!emoji || [...emoji].length > 4) return { error: "اكتب إيموجي واحداً للمود" };
  if (!/^#[0-9a-f]{6}$/i.test(color)) return { error: "اللون بصيغة #RRGGBB" };
  const raw = String(formData.get("sortOrder") ?? "")
    .trim()
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  const order = raw === "" ? null : Number(raw);
  return {
    emoji,
    name,
    color,
    sortOrder: order !== null && Number.isFinite(order) ? Math.max(0, Math.min(999, Math.round(order))) : null,
    hidden: formData.get("hidden") === "on",
  };
}

export async function createMood(_prev: AdminResult, formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const input = readMood(formData);
  if ("error" in input) return input;
  const last = await prisma.mood.aggregate({ _max: { sortOrder: true } });
  await prisma.mood.create({
    data: { ...input, sortOrder: input.sortOrder ?? (last._max.sortOrder ?? -1) + 1 },
  });
  revalidatePath("/admin", "layout");
  return { ok: "أُضيف المود — ارفع صورته من بطاقته" };
}

export async function updateMood(id: string, _prev: AdminResult, formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const input = readMood(formData);
  if ("error" in input) return input;
  const { sortOrder, ...rest } = input;
  const saved = await prisma.mood.updateMany({
    where: { id },
    data: { ...rest, ...(sortOrder === null ? {} : { sortOrder }) },
  });
  if (saved.count === 0) return { error: "المود غير موجود" };
  revalidatePath("/admin", "layout");
  return { ok: "تمّ الحفظ" };
}

/**
 * المودُ المستعمَل لا يُحذف بل يُخفى: لحظاتٌ نُشرت به تبقى تقرأ وجهَه واسمَه. وغيرُ
 * المستعمَل يُحذف وصورتُه تذهب ببكسلاتها (القاعدة ١٠٤).
 */
export async function deleteMood(id: string, _prev: AdminResult, _formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const mood = await prisma.mood.findUnique({
    where: { id },
    select: { mediaId: true, _count: { select: { moments: true } } },
  });
  if (!mood) return { error: "المود غير موجود" };
  if (mood._count.moments > 0) {
    await prisma.mood.update({ where: { id }, data: { hidden: true } });
    revalidatePath("/admin", "layout");
    return { ok: "المود مستعمَل في لحظات — أُخفي ولم يُحذف" };
  }
  await prisma.mood.delete({ where: { id } });
  if (mood.mediaId) await dropMedia([mood.mediaId]).catch(() => {});
  revalidatePath("/admin", "layout");
  return { ok: "حُذف المود" };
}

/** صورةُ المود: تملأ لوحتَه في الخطّ الزمنيّ. والسابقةُ تذهب ببكسلاتها. */
export async function setMoodImage(id: string, formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const { file, width, height } = picture(formData);
  const before = await prisma.mood.findUnique({ where: { id }, select: { mediaId: true } });
  if (!before) throw new Error("المود غير موجود");
  const media = await storeUpload(admin.id, file, width, height);
  await prisma.mood.update({ where: { id }, data: { mediaId: media.id } });
  if (before.mediaId) await dropMedia([before.mediaId]).catch(() => {});
  revalidatePath("/admin", "layout");
}

export async function clearMoodImage(id: string): Promise<void> {
  await requireAdmin();
  const before = await prisma.mood.findUnique({ where: { id }, select: { mediaId: true } });
  if (!before?.mediaId) return;
  await prisma.mood.update({ where: { id }, data: { mediaId: null } });
  await dropMedia([before.mediaId]).catch(() => {});
  revalidatePath("/admin", "layout");
}

// ───────────────────────────── الشارات (القاعدة ٥٢٣) ─────────────────────────────

function readBadge(formData: FormData): { name: string; description: string; note: string; color: string } | { error: string } {
  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const note = String(formData.get("note") ?? "").trim();
  const color = String(formData.get("color") ?? "").trim().toLowerCase();
  if (!name || name.length > 24) return { error: "اسم الشارة من حرفٍ إلى ٢٤" };
  if (description.length > 200) return { error: "الوصف ٢٠٠ حرفٍ على الأكثر" };
  if (note.length > 60) return { error: "السطرُ الملوّن ٦٠ حرفاً على الأكثر" };
  if (!/^#[0-9a-f]{6}$/.test(color)) return { error: "لونٌ غير صالح" };
  return { name, description, note, color };
}

function revalidateBadges() {
  revalidatePath("/admin", "layout");
}

export async function createBadge(_prev: AdminResult, formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const input = readBadge(formData);
  if ("error" in input) return input;
  const last = await prisma.badge.aggregate({ _max: { sortOrder: true } });
  await prisma.badge.create({ data: { ...input, sortOrder: (last._max.sortOrder ?? -1) + 1 } });
  revalidateBadges();
  return { ok: "أُضيفت الشارة — ارفع صورتها من بطاقتها" };
}

export async function updateBadge(id: string, _prev: AdminResult, formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const input = readBadge(formData);
  if ("error" in input) return input;
  const order = Number(formData.get("sortOrder"));
  const saved = await prisma.badge.updateMany({
    where: { id },
    data: { ...input, ...(Number.isFinite(order) ? { sortOrder: Math.max(0, Math.min(999, Math.round(order))) } : {}) },
  });
  if (saved.count === 0) return { error: "الشارة غير موجودة" };
  revalidateBadges();
  return { ok: "تمّ الحفظ" };
}

/** حذفُ الشارة يسحبها من كلّ حامليها (`Cascade`)، وصورتُها تذهب ببكسلاتها (القاعدة ١٠٤). */
export async function deleteBadge(id: string, _prev: AdminResult, _formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const badge = await prisma.badge.findUnique({ where: { id }, select: { mediaId: true } });
  if (!badge) return { error: "الشارة غير موجودة" };
  await prisma.badge.delete({ where: { id } });
  if (badge.mediaId) await dropMedia([badge.mediaId]).catch(() => {});
  revalidateBadges();
  return { ok: "حُذفت الشارة وسُحبت من حامليها" };
}

/** صورةُ الشارة: PNG بشفافيّتها — قرصٌ يجلس بجانب الاسم. والسابقةُ تذهب ببكسلاتها. */
export async function setBadgeImage(id: string, formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const { file, width, height } = picture(formData);
  const before = await prisma.badge.findUnique({ where: { id }, select: { mediaId: true } });
  if (!before) throw new Error("الشارة غير موجودة");
  const media = await storeUpload(admin.id, file, width, height);
  await prisma.badge.update({ where: { id }, data: { mediaId: media.id } });
  if (before.mediaId) await dropMedia([before.mediaId]).catch(() => {});
  revalidateBadges();
}

/**
 * منحُ الشارة برقم العضوية — رقمٌ أو أرقامٌ يفصلها فراغٌ أو فاصلة (كأعضاء المجموعة، القاعدة ٢١٥)،
 * والعربيّةُ تُحوَّل. ومن يحملها لا يُكتب مرّتين (القيدُ الفريد).
 */
export async function grantBadge(id: string, _prev: AdminResult, formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const raw = String(formData.get("members") ?? "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  const numbers = [...new Set(raw.split(/[\s,،]+/).map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 200);
  if (!numbers.length) return { error: "اكتب رقم عضويةٍ أو أكثر" };
  const badge = await prisma.badge.findUnique({ where: { id }, select: { id: true } });
  if (!badge) return { error: "الشارة غير موجودة" };
  const people = await prisma.user.findMany({ where: { memberNo: { in: numbers } }, select: { id: true, memberNo: true } });
  const missing = numbers.filter((n) => !people.some((p) => p.memberNo === n));
  const done = await prisma.userBadge.createMany({
    data: people.map((p) => ({ userId: p.id, badgeId: id })),
    skipDuplicates: true,
  });
  revalidateBadges();
  const tail = missing.length ? ` — لا حساب بالرقم ${missing.join("، ")}` : "";
  return { ok: `مُنحت لـ${done.count} حساب${tail}` };
}

export async function revokeBadge(badgeId: string, userId: string): Promise<void> {
  await requireAdmin();
  await prisma.userBadge.deleteMany({ where: { badgeId, userId } });
  revalidateBadges();
}

/** من صفحة الحساب: تبديلُ شارةٍ واحدة عليه. */
export async function toggleUserBadge(userId: string, badgeId: string): Promise<void> {
  await requireAdmin();
  const had = await prisma.userBadge.deleteMany({ where: { userId, badgeId } });
  if (had.count === 0) {
    const badge = await prisma.badge.findUnique({ where: { id: badgeId }, select: { id: true } });
    if (badge) await prisma.userBadge.create({ data: { userId, badgeId } });
  }
  revalidateBadges();
}

// ───────────────────────── «من كان هنا» مفتوحة (القاعدة ٤٨٥) ─────────────────────────

/**
 * مفتاحُ «من كان هنا» في الرئيسيّة — **بقرار المالك**: مفعّلاً يرى قارئُ لحظة المكان كلَّ من
 * زاره في ٢٤ ساعة صديقاً أو غريباً، ومطفأً يعود الوضعُ كما كان. صفٌّ في `SiteText` يقرؤه
 * الخادمُ والويب نصف دقيقةٍ في الذاكرة، والإطفاءُ حذفُه.
 */
export async function setVisitorsOpen(_prev: AdminResult, formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const on = formData.get("open") === "1";
  if (on) {
    await prisma.siteText.upsert({
      where: { key: "visitors.open" },
      create: { key: "visitors.open", value: "1" },
      update: { value: "1" },
    });
  } else {
    await prisma.siteText.deleteMany({ where: { key: "visitors.open" } });
  }
  revalidatePath("/admin", "layout");
  return { ok: on ? "فُعّلت — من زار المكان اليوم يظهر للجميع" : "أُطفئت — عاد الوضع كما كان" };
}

// ───────────────────────── «آثار لايت» (القاعدة ٥٨٣) ─────────────────────────

/**
 * مفتاحُ «آثار لايت» في الرئيسيّة — **بقرار المالك**: الباقةُ مخفيّةٌ عن الناس حتى تعتمد آبل منتجَيها،
 * والمالكُ وممنوحُ اللوحة كلّها يرونها قبله ليجرّبوها. صفٌّ في `SiteText` يقرؤه الخادمُ نصف دقيقةٍ في
 * الذاكرة، والإطفاءُ حذفُه.
 */
export async function setLiteOpen(_prev: AdminResult, formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const on = formData.get("open") === "1";
  if (on) {
    await prisma.siteText.upsert({
      where: { key: "lite.open" },
      create: { key: "lite.open", value: "1" },
      update: { value: "1" },
    });
  } else {
    await prisma.siteText.deleteMany({ where: { key: "lite.open" } });
  }
  revalidatePath("/admin", "layout");
  return { ok: on ? "فُتحت — «آثار لايت» تظهر للجميع في المتجر وصفحة الاشتراك" : "أُخفيت — تظهر لكم وحدكم" };
}

// ─────────────────────────────── المدونة ───────────────────────────────
// القاعدة ٤٩٠: يكتب فيها المالكُ وممنوحُ اللوحة كلّها ومن مُنح «المدونة» (`canBlog`).
// والدرجةُ من الصفّ في كلّ إجراء لا من الجلسة (القاعدة ١٣).

async function requireBlogger() {
  const user = await requirePanel();
  const row = await prisma.user.findUnique({
    where: { id: user.id },
    select: { role: true, adminScope: true, canBlog: true },
  });
  if (!row || !(row.role === "ADMIN" || row.adminScope === "ALL" || row.canBlog)) {
    throw new Error("المدونة لمن مُنح صلاحيتها");
  }
  // كلُّ من له صلاحيةُ المدونة يرى كلَّ مقالاتها ويحرّرها — لا ما كتبه وحده (بقرار المالك).
  return { id: user.id, all: true };
}

async function blogPostOf(id: string, editor: { id: string; all: boolean }) {
  const post = await prisma.blogPost.findUnique({
    where: { id },
    select: { id: true, authorId: true, slug: true, published: true, publishedAt: true, coverMediaId: true },
  });
  if (!post || (!editor.all && post.authorId !== editor.id)) return null;
  return post;
}

function revalidateBlog(slug?: string) {
  revalidatePath("/blog");
  if (slug) revalidatePath(`/blog/${encodeURIComponent(slug)}`);
  revalidatePath("/admin", "layout");
}

export async function createBlogPost(): Promise<void> {
  const editor = await requireBlogger();
  const post = await prisma.blogPost.create({
    data: { title: "مقال جديد", slug: `draft-${Date.now().toString(36)}`, authorId: editor.id },
    select: { id: true },
  });
  revalidatePath("/admin", "layout");
  redirect(`/admin?s=blog&open=${post.id}`);
}

export async function saveBlogPost(id: string, formData: FormData): Promise<AdminResult> {
  const editor = await requireBlogger();
  const post = await blogPostOf(id, editor);
  if (!post) return { error: "المقال غير موجود" };

  const title = String(formData.get("title") ?? "").trim();
  if (!title) return { error: "اكتب العنوان" };
  if (title.length > BLOG_TITLE_MAX) return { error: `العنوان ${BLOG_TITLE_MAX} حرفاً على الأكثر` };
  const excerpt = String(formData.get("excerpt") ?? "").trim().slice(0, BLOG_EXCERPT_MAX);
  const category = String(formData.get("category") ?? "").trim().slice(0, BLOG_CATEGORY_MAX);
  const slug = slugify(String(formData.get("slug") ?? "") || title);
  if (!slug) return { error: "اكتب رابطاً للمقال" };

  let blocks: Block[];
  try {
    const parsed = blocksSchema.safeParse(JSON.parse(String(formData.get("blocks") ?? "[]")));
    if (!parsed.success) return { error: "في المتن كتلةٌ غير صالحة" };
    blocks = parsed.data;
  } catch {
    return { error: "تعذّرت قراءة المتن" };
  }

  // الصورُ في المتن صورُ هذا المقال وحده: معرّفٌ من مقالٍ آخر لا يُقبل.
  const used = blockImages(blocks);
  const mine = await prisma.blogImage.findMany({ where: { postId: id }, select: { mediaId: true } });
  const own = new Set(mine.map((one) => one.mediaId));
  if (used.some((mediaId) => !own.has(mediaId))) return { error: "في المتن صورةٌ ليست من هذا المقال" };

  const clash = await prisma.blogPost.findFirst({ where: { slug, id: { not: id } }, select: { id: true } });
  if (clash) return { error: "هذا الرابط لمقالٍ آخر" };

  const published = formData.get("published") === "on";
  await prisma.blogPost.update({
    where: { id },
    data: {
      title,
      excerpt,
      category,
      slug,
      blocks,
      published,
      // تاريخُ النشر الأوّل يبقى: إخفاءُ المقال وإعادتُه لا يرفعه إلى أعلى القائمة.
      publishedAt: published ? (post.publishedAt ?? new Date()) : post.publishedAt,
    },
  });

  // صورٌ رُفعت ثمّ حُذفت من المتن تذهب ببكسلاتها (القاعدة ١٠٤).
  const stale = [...own].filter((mediaId) => !used.includes(mediaId));
  if (stale.length) {
    await prisma.blogImage.deleteMany({ where: { mediaId: { in: stale } } });
    await dropMedia(stale);
  }

  revalidateBlog(post.slug);
  revalidateBlog(slug);
  return { ok: published ? "نُشر المقال" : "حُفظت المسودة" };
}

/** صورةٌ في المتن: تُرفع وتُربط بالمقال، والمحرّرُ يضع معرّفَها في كتلته. */
export async function uploadBlogImage(id: string, formData: FormData): Promise<{ mediaId?: string; error?: string }> {
  const editor = await requireBlogger();
  const post = await blogPostOf(id, editor);
  if (!post) return { error: "المقال غير موجود" };
  try {
    const { file, width, height } = picture(formData);
    const media = await storeUpload(editor.id, file, width, height);
    await prisma.blogImage.create({ data: { mediaId: media.id, postId: id } });
    return { mediaId: media.id };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "تعذّر رفع الصورة" };
  }
}

export async function setBlogCover(id: string, formData: FormData): Promise<AdminResult> {
  const editor = await requireBlogger();
  const post = await blogPostOf(id, editor);
  if (!post) return { error: "المقال غير موجود" };
  try {
    const { file, width, height } = picture(formData);
    const media = await storeUpload(editor.id, file, width, height);
    await prisma.blogPost.update({ where: { id }, data: { coverMediaId: media.id } });
    if (post.coverMediaId) await dropMedia([post.coverMediaId]);
  } catch (error) {
    return { error: error instanceof Error ? error.message : "تعذّر رفع الصورة" };
  }
  revalidateBlog(post.slug);
  return { ok: "تمّ تغيير الغلاف" };
}

export async function clearBlogCover(id: string): Promise<void> {
  const editor = await requireBlogger();
  const post = await blogPostOf(id, editor);
  if (!post?.coverMediaId) return;
  await prisma.blogPost.update({ where: { id }, data: { coverMediaId: null } });
  await dropMedia([post.coverMediaId]);
  revalidateBlog(post.slug);
}

export async function deleteBlogPost(id: string): Promise<AdminResult> {
  const editor = await requireBlogger();
  const post = await blogPostOf(id, editor);
  if (!post) return { error: "المقال غير موجود" };
  const images = await prisma.blogImage.findMany({ where: { postId: id }, select: { mediaId: true } });
  await prisma.blogPost.delete({ where: { id } });
  await dropMedia([...images.map((one) => one.mediaId), ...(post.coverMediaId ? [post.coverMediaId] : [])]);
  revalidateBlog(post.slug);
  redirect("/admin?s=blog");
}

/* ─────────────────────── «اكتشف العالم» (القاعدة ٥٠١) ─────────────────────── */

/** حدّا طلبات الصداقة اليوميّة من الاكتشاف — المجانيّ وآثار+. */
export async function setWorldLimits(_prev: AdminResult, formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const read = (key: string) => Number(String(formData.get(key) ?? "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))));
  const free = read("free");
  const plus = read("plus");
  if (![free, plus].every((n) => Number.isInteger(n) && n >= 0 && n <= 500)) return { error: "اكتب رقمين من ٠ إلى ٥٠٠" };
  if (plus < free) return { error: "حدّ آثار+ لا يقلّ عن المجانيّ" };
  for (const [key, value] of [["discover.limit.free", free], ["discover.limit.plus", plus]] as const) {
    await prisma.siteText.upsert({ where: { key }, create: { key, value: String(value) }, update: { value: String(value) } });
  }
  revalidatePath("/admin", "layout");
  return { ok: "تمّ الحفظ" };
}

/** إخفاءُ حسابٍ من النتائج، أو منعُه من الميزة كلّها — بسطرٍ في السجلّ. */
export async function setWorldFlag(userId: string, flag: "hidden" | "banned", on: boolean): Promise<void> {
  const admin = await requireAdmin();
  // المنعُ يُسقط الظهورَ ويُكتب في سجلّ الموافقات (القاعدة ٥٠٥): من مُنع لم يسحب موافقتَه بيده.
  const drop = flag === "banned" && on
    ? await prisma.user.findUnique({ where: { id: userId }, select: { discoverOn: true } })
    : null;
  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: flag === "hidden" ? { discoverHidden: on } : on ? { discoverBanned: true, discoverOn: false } : { discoverBanned: false },
    }),
    ...(drop?.discoverOn
      ? [prisma.discoverConsent.create({ data: { userId, action: "REVOKED", version: DISCOVER_CONSENT_VERSION, text: "مُنع من اكتشف العالم من اللوحة", via: "admin" } })]
      : []),
    prisma.moderationLog.create({
      data: {
        adminId: admin.id,
        ownerId: userId,
        action: flag === "hidden" ? (on ? "WORLD_HIDDEN" : "WORLD_SHOWN") : on ? "WORLD_BANNED" : "WORLD_UNBANNED",
        targetId: userId,
      },
    }),
  ]);
  revalidatePath("/admin", "layout");
}

/**
 * الترتيبُ اليدويّ بالمركز (القاعدة ٥١٣) — بقرار المالك، نقضاً للرفع بالنقاط والتثبيت الثنائيّ:
 * `discoverBoost` = المركزُ (١ الأعلى، ٠ لا مركز). المرتَّبون يدوياً يجلسون أعلى النتائج بترتيبٍ
 * ثابتٍ للجميع (مفتاحُ الترتيب الأوّل غيرُ المخلوط)، ومن تحتهم على النشاط. والمراكزُ تبقى متتابعةً
 * ١..ك بلا فجوات، فكتابةُ مركزٍ تُزيح الباقين وتُعيد الترقيم. والمراكزُ ١/٢/٣ تلبس التاج في البطاقة.
 */
async function reorderWorld(adminId: string, userId: string, pos: number): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const placed = await tx.user.findMany({
      where: { discoverBoost: { gt: 0 }, id: { not: userId } },
      orderBy: { discoverBoost: "asc" },
      select: { id: true, discoverBoost: true },
    });
    const order = placed.map((p) => p.id);
    if (pos > 0) order.splice(Math.min(pos - 1, order.length), 0, userId);
    // أعِد الترقيم ١..ك لمن تغيّر مركزُه فقط، وصفّر من أُزيل.
    const before = new Map(placed.map((p) => [p.id, p.discoverBoost]));
    const writes: Promise<unknown>[] = [];
    order.forEach((id, i) => {
      if (before.get(id) !== i + 1) writes.push(tx.user.update({ where: { id }, data: { discoverBoost: i + 1 } }));
    });
    if (pos === 0) writes.push(tx.user.update({ where: { id: userId }, data: { discoverBoost: 0 } }));
    writes.push(
      tx.moderationLog.create({
        data: { adminId, ownerId: userId, action: "WORLD_LIFT", targetId: userId, snippet: pos > 0 ? `المركز ${pos}` : "أزيل من الترتيب" },
      }),
    );
    await Promise.all(writes);
  });
  revalidatePath("/admin", "layout");
}

/** تحديدُ مركزِ المستخدم برقمٍ — يقفز إليه، ويُزاح الباقون. */
export async function setWorldRank(userId: string, _prev: AdminResult, formData: FormData): Promise<AdminResult> {
  const admin = await requireAdmin();
  const n = Number(String(formData.get("pos") ?? "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).trim());
  if (!Number.isInteger(n) || n < 1 || n > 999) return { error: "اكتب رقم مركزٍ من ١ فأكثر" };
  await reorderWorld(admin.id, userId, n);
  return { ok: `المركز ${n}` };
}

/** إزالةُ المستخدم من الترتيب اليدويّ — يرجع إلى ترتيب النشاط. */
export async function clearWorldRank(userId: string): Promise<void> {
  const admin = await requireAdmin();
  await reorderWorld(admin.id, userId, 0);
}

/**
 * حسمُ طلب تصحيح تاريخ الميلاد (القاعدة ٥٠٣): القبولُ يكتب التاريخَ المطلوب ويرفع المراجعة، والرفضُ
 * يُقال لصاحبه بسببه. والسببُ شرطٌ في الحالين ويُكتب في السجلّ بلا التاريخ. ومن صار دون ١٨ يخرج من
 * الاكتشاف في الحال، ومن صار دون ١٣ تبقى مراجعتُه معلّقة.
 */
export async function decideAgeCorrection(id: string, approve: boolean, _prev: AdminResult, formData: FormData): Promise<AdminResult> {
  const admin = await requireAdmin();
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 200);
  if (reason.length < 3) return { error: "اكتب السبب" };
  const row = await prisma.ageCorrection.findUnique({ where: { id }, select: { userId: true, state: true, requested: true } });
  if (!row || row.state !== "PENDING") return { error: "الطلب غير موجود أو حُسم" };

  const age = ageOn(row.requested);
  const child = age < 13;
  const minor = age < 18;
  const decided = await prisma.ageCorrection.updateMany({
    where: { id, state: "PENDING" },
    data: { state: approve ? "APPROVED" : "REJECTED", reason, decidedById: admin.id, decidedAt: new Date() },
  });
  if (!decided.count) return { error: "حُسم الطلب من غيرك" };

  await prisma.$transaction([
    ...(approve
      ? [
          prisma.user.update({
            where: { id: row.userId },
            data: {
              birthDate: row.requested,
              ageSource: "ADMIN",
              ageCheckedAt: new Date(),
              ageReview: child,
              ...(minor ? { discoverOn: false } : {}),
            },
          }),
          ...(minor
            ? [prisma.discoverConsent.create({ data: { userId: row.userId, action: "REVOKED", version: DISCOVER_CONSENT_VERSION, text: "سقطت الأهليّة بتصحيح العمر", via: "admin" } })]
            : []),
        ]
      : []),
    prisma.moderationLog.create({
      data: {
        adminId: admin.id,
        ownerId: row.userId,
        action: "AGE_REVIEWED",
        targetId: row.userId,
        snippet: `${approve ? "قبول" : "رفض"} طلب تصحيح تاريخ الميلاد${approve && child ? " · دون ١٣ — المراجعة باقية" : ""} — ${reason}`,
      },
    }),
  ]);
  revalidatePath("/admin", "layout");
  return { ok: approve ? "قُبل الطلب" : "رُفض الطلب" };
}

/**
 * مراجعةُ العمر: تصحيحُ تاريخ الميلاد أو حسمُ مراجعةٍ معلّقة — للمالك وممنوح اللوحة كلّها، ومعه
 * سببُه في السجلّ بلا التاريخ نفسه (لا يُنسخ التاريخُ إلى سجلٍّ يقرؤه غيرُ المخوّل).
 */
export async function reviewAge(userId: string, _prev: AdminResult, formData: FormData): Promise<AdminResult> {
  const admin = await requireAdmin();
  const raw = String(formData.get("birth") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 200);
  const keepReview = formData.get("keep") === "on";
  if (reason.length < 3) return { error: "اكتب سبب المراجعة" };
  const birth = raw ? parseBirth(raw) : null;
  if (raw && !birth) return { error: "تاريخ غير صحيح" };
  const minor = birth ? ageOn(birth) < 18 : false;
  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: {
        ...(birth ? { birthDate: birth, ageSource: "ADMIN", ageCheckedAt: new Date() } : {}),
        ageReview: keepReview,
        // من صار دون الثامنة عشرة يخرج من الاكتشاف في الحال.
        ...(minor || keepReview ? { discoverOn: false } : {}),
      },
    }),
    prisma.moderationLog.create({
      data: { adminId: admin.id, ownerId: userId, action: "AGE_REVIEWED", targetId: userId, snippet: `${birth ? "صُحّح تاريخ الميلاد" : "بلا تغيير في التاريخ"}${keepReview ? " · المراجعة باقية" : ""} — ${reason}` },
    }),
    ...(minor && birth
      ? [prisma.discoverConsent.create({ data: { userId, action: "REVOKED", version: DISCOVER_CONSENT_VERSION, text: "سقطت الأهليّة بتصحيح العمر", via: "admin" } })]
      : []),
  ]);
  revalidatePath("/admin", "layout");
  return { ok: "تمّ الحفظ" };
}

// ─────────────────── شريطُ التنبيه وبطاقةُ التقييم (القاعدة ٥٣٢) ───────────────────

const HEX = /^#[0-9a-fA-F]{6}$/;

async function writeTexts(pairs: Record<string, string>) {
  for (const [key, value] of Object.entries(pairs)) {
    if (value === "") await prisma.siteText.deleteMany({ where: { key } });
    else await prisma.siteText.upsert({ where: { key }, create: { key, value }, update: { value } });
  }
}

/**
 * شريطُ تنبيهٍ تحت الرأس لكلّ مستخدم — نصٌّ ولونان، ويبقى حتى يُطفأ من هنا. والخادمُ
 * يقرؤه نصف دقيقةٍ في الذاكرة، فالتغييرُ يصل خلالها.
 */
export async function saveBanner(formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const on = formData.get("on") === "1";
  const text = String(formData.get("text") ?? "").trim();
  const bg = String(formData.get("bg") ?? "");
  const fg = String(formData.get("fg") ?? "");
  if (on && !text) return { error: "اكتب نصّ التنبيه" };
  if (text.length > 160) return { error: "النصّ أطول من ١٦٠ حرفاً" };
  if (!HEX.test(bg) || !HEX.test(fg)) return { error: "اللون غير صالح" };
  await writeTexts({ "banner.on": on ? "1" : "", "banner.text": text, "banner.bg": bg, "banner.fg": fg });
  revalidatePath("/", "layout");
  revalidatePath("/admin", "layout");
  return { ok: on ? "الشريط ظاهر للجميع" : "الشريط مطفأ" };
}

/**
 * بطاقةُ التقييم — **بقرار المالك**: صورةٌ وعنوانٌ ووصفٌ وزرّ، تظهر في موعد طلب التقييم
 * (القاعدة ١٠٤ب) وزرُّها يفتح نافذةَ المتجر. ومطفأةً يُطلب التقييمُ بنافذة النظام وحدها.
 */
export async function saveRateCard(formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const on = formData.get("on") === "1";
  const title = String(formData.get("title") ?? "").trim();
  const text = String(formData.get("text") ?? "").trim();
  const button = String(formData.get("button") ?? "").trim();
  if (title.length > 60 || text.length > 240 || button.length > 24) return { error: "نصٌّ أطول من حدّه" };
  await writeTexts({ "rate.on": on ? "1" : "", "rate.title": title, "rate.text": text, "rate.button": button });
  const img = formData.get("image");
  if (img instanceof File && img.size > 0) await setSiteImage("rate", formData);
  else if (formData.get("clearImage") === "1") await clearSiteImage("rate");
  revalidatePath("/admin", "layout");
  return { ok: on ? "البطاقة مفعّلة" : "البطاقة مطفأة — نافذة النظام وحدها" };
}

/**
 * إتاحةُ لعبةٍ من اللوحة (القاعدة ٥٤١): مطفأة، أو للمشرفين، أو لهم ولمختبرين بأرقام
 * عضويّتهم، أو للجميع. والخادمُ يقرؤها نصف دقيقةٍ في الذاكرة، فيسري التغييرُ بعدها.
 */
/**
 * قاموسُ «إنسان حيوان جماد» (القاعدة ٥٤٩): المشرفُ يصحّح حكمَ Gemini على كلمة — يصير `ADMIN`
 * فلا يكتب فوقه الحكَم، ويُحذف ما لا يستحقّ البقاء فيُسأل عنه من جديد في أوّل مرّة.
 */
export async function setGameWord(id: string, verdict: "valid" | "invalid" | "forget"): Promise<void> {
  await requireAdmin();
  if (verdict === "forget") await prisma.gameWord.deleteMany({ where: { id } });
  else await prisma.gameWord.updateMany({ where: { id }, data: { valid: verdict === "valid", source: "ADMIN" } });
  revalidatePath("/admin", "layout");
}

/**
 * صورةٌ من تصميم اللعبة (القاعدة ٥٥٩): صورةُ الطاولة أو حجرُ لونٍ أو ظهرُ الورق — تتبدّل في الطاولة
 * خلال دقيقة بلا نشر نسخة. والخانةُ من قائمةٍ مغلقة لكلّ لعبة، والسابقةُ تذهب ببكسلاتها.
 */
export async function setGameAsset(kind: string, slot: string, formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  if (!isGameSlot(kind, slot)) throw new Error("خانة غير معروفة");
  const { file, width, height } = picture(formData);
  const game = kind as "XO";
  const before = await prisma.gameAsset.findUnique({ where: { kind_slot: { kind: game, slot } }, select: { mediaId: true } });
  const media = await storeUpload(admin.id, file, width, height);
  await prisma.gameAsset.upsert({
    where: { kind_slot: { kind: game, slot } },
    create: { kind: game, slot, mediaId: media.id },
    update: { mediaId: media.id },
  });
  if (before) await dropMedia([before.mediaId]).catch(() => {});
  revalidatePath("/admin", "layout");
}

/**
 * موسيقى اللعبة (القاعدة ٥٦٠): MP3 أو M4A يُعاد بلا نهاية مكان الموسيقى المولَّدة. والصيغةُ من البايتات لا من
 * `type` (القاعدة ١٨١) — رأسُ ID3 أو إطارُ MPEG، أو `ftyp` في M4A.
 */
export async function setGameMusic(kind: string, formData: FormData): Promise<string | null> {
  const admin = await requireAdmin();
  if (!isGameSlot(kind, "music")) return "لعبة غير معروفة";
  const file = formData.get("audio");
  if (!(file instanceof File) || file.size === 0) return "ما وصل الملف";
  if (file.size > GAME_MUSIC_BYTES) return "الملف أكبر من ٢ ميغا — اختصره أو اخفض جودته";
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const mp3 = (head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33) || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0);
  const m4a = head[4] === 0x66 && head[5] === 0x74 && head[6] === 0x79 && head[7] === 0x70;
  if (!mp3 && !m4a) return "يُقبل MP3 أو M4A فقط";
  const typed = new File([file], mp3 ? "music.mp3" : "music.m4a", { type: mp3 ? "audio/mpeg" : "audio/mp4" });
  const game = kind as "XO";
  const before = await prisma.gameAsset.findUnique({ where: { kind_slot: { kind: game, slot: "music" } }, select: { mediaId: true } });
  let media;
  try {
    media = await storeClip(admin.id, typed, "audio");
  } catch (problem) {
    return problem instanceof Error ? problem.message : "تعذّر الرفع";
  }
  await prisma.gameAsset.upsert({
    where: { kind_slot: { kind: game, slot: "music" } },
    create: { kind: game, slot: "music", mediaId: media.id },
    update: { mediaId: media.id },
  });
  if (before) await dropMedia([before.mediaId]).catch(() => {});
  revalidatePath("/admin", "layout");
  return null;
}

/** ألوانُ اللاعبين الأربعة ولونُ اللمسة (القاعدة ٥٦٠) — «الأصل» يمحوها فتعود ألوانُ «ليل آثار». */
export async function saveGameColors(kind: string, _prev: AdminResult, formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  if (!isGameSlot(kind, "table")) return { error: "لعبة غير معروفة" };
  const game = kind as "XO";
  if (formData.get("reset")) {
    await prisma.gameSetting.upsert({ where: { kind: game }, create: { kind: game, colors: [], accent: null }, update: { colors: [], accent: null } });
    revalidatePath("/admin", "layout");
    return { ok: "رجعت الألوان الأصلية" };
  }
  const colors = [0, 1, 2, 3].map((i) => String(formData.get(`c${i}`) ?? ""));
  const accent = String(formData.get("accent") ?? "");
  if (!colors.every((c) => GAME_HEX.test(c)) || !GAME_HEX.test(accent)) return { error: "الألوان بصيغة #RRGGBB" };
  await prisma.gameSetting.upsert({ where: { kind: game }, create: { kind: game, colors, accent }, update: { colors, accent } });
  revalidatePath("/admin", "layout");
  return { ok: "تمّ الحفظ — يصل الطاولات خلال دقيقة" };
}

/** يُرجع الخانةَ إلى رسم «ليل آثار». */
export async function clearGameAsset(kind: string, slot: string): Promise<void> {
  await requireAdmin();
  if (!isGameSlot(kind, slot)) return;
  const game = kind as "XO";
  const row = await prisma.gameAsset.findUnique({ where: { kind_slot: { kind: game, slot } }, select: { mediaId: true } });
  if (!row) return;
  await prisma.gameAsset.delete({ where: { kind_slot: { kind: game, slot } } });
  await dropMedia([row.mediaId]).catch(() => {});
  revalidatePath("/admin", "layout");
}

export async function saveGameSetting(kind: string, _prev: AdminResult, formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  if (kind !== "XO" && kind !== "CONNECT4" && kind !== "DOTS" && kind !== "LETTERS" && kind !== "JACKAROO" && kind !== "LUDO" && kind !== "BALOOT")
    return { error: "لعبة غير معروفة" };
  const game = kind as "XO" | "CONNECT4" | "DOTS" | "LETTERS" | "JACKAROO" | "LUDO" | "BALOOT";
  const access = String(formData.get("access") ?? "");
  if (!["OFF", "STAFF", "TESTERS", "ALL"].includes(access)) return { error: "اختر من يلعب" };
  const raw = String(formData.get("testers") ?? "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  const numbers = [...new Set(raw.split(/[\s,،]+/).filter(Boolean).map(Number))];
  if (numbers.some((n) => !Number.isInteger(n) || n < 1)) return { error: "أرقام العضوية أعداد صحيحة" };
  if (numbers.length > 200) return { error: "٢٠٠ مختبر على الأكثر" };
  const found = numbers.length
    ? await prisma.user.findMany({ where: { memberNo: { in: numbers } }, select: { memberNo: true } })
    : [];
  const missing = numbers.filter((n) => !found.some((row) => row.memberNo === n));
  if (missing.length) return { error: `لا حساب برقم ${missing.join("، ")}` };
  await prisma.gameSetting.upsert({
    where: { kind: game },
    create: { kind: game, access: access as "OFF", testers: numbers },
    update: { access: access as "OFF", testers: numbers },
  });
  revalidatePath("/admin", "layout");
  return { ok: "تمّ الحفظ — يسري خلال نصف دقيقة" };
}
