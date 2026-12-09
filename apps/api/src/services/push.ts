import { prisma } from "@athar/db";
import { pushImageUrl } from "./push-image";
import { forgetAllNotifications, forgetNotifications, unseenCount } from "./notifications";

/**
 * تنبيهاتُ الجهاز عبر خدمة Expo.
 *
 * نرسل إلى `exp.host` لا إلى APNs وFCM مباشرةً: خدمةُ Expo تعرف أيُّ
 * رمزٍ لأيّ منصّة فتوصّله، فلا يحمل خادمُنا شهادةَ آبل ومفتاحَ قوقل ولا
 * يكتب بروتوكولين — والمفاتيح تُرفع مرّةً إلى EAS.
 *
 * **والإرسال لا يُنتظر ولا يُوقف شيئاً**: من علّق على لحظةٍ لا ينتظر
 * ردّ خادمِ تنبيهاتٍ ثالث، وفشلُ التنبيه لا يُلغي التعليق.
 */
const ENDPOINT = "https://exp.host/--/api/v2/push/send";

/** أنواعُ ما يُنبَّه عليه — ولكلٍّ مفتاحُه في تفضيلات صاحبه. */
export type PushKind =
  | "DM"
  | "FRIEND"
  | "TAG"
  | "REACTION"
  | "COMMENT"
  /** تعليقٌ جديد على لحظةٍ علّق عليها صاحبُ التنبيه (القاعدة ٤٦٦). */
  | "REPLY"
  | "STORE"
  /** منحٌ من الإدارة — يخصّ صاحبه وحده، فلا مفتاحَ يُطفئه (القاعدة ١٩٨). */
  | "GRANT"
  /** الذكرياتُ ومناسباتُ الصداقة وآثرك السنويّ (القاعدة ٢٣٥). */
  | "MEMORY"
  /** أحدٌ قريبٌ فتح «من حولك» (القاعدة ٢٨٢) — مطفأٌ حتى يفعّله صاحبُه. */
  | "NEARBY"
  /** صديقٌ اختاره صاحبُه نزّل قصّةً أو نوتاً (القاعدة ٣١٩) — الاختيارُ هو المفتاح. */
  | "STORY"
  /** تنبيهُ المشرف لكلّ مستخدم (القاعدة ٣٦٣) — خبرٌ من التطبيق نفسه، والوضعُ الهادئ يسري عليه. */
  | "NEWS"
  /** ردُّ الدعم على تذكرة صاحبه (القاعدة ٤٨٠) — يخصّه وحده، فلا مفتاحَ يُطفئه. */
  | "SUPPORT"
  /** دخولٌ من جهازٍ جديد (القاعدة ٥٤٠) — بلا مفتاحٍ يُطفئه، والوضعُ الهادئ يسري عليه والبريدُ يصل. */
  | "SECURITY"
  /** دورُك في لعبةٍ داخل لحظة، أو انضمّ خصمُك (القاعدة ٥٤١) — يخصّ لاعبَيها وحدهما. */
  | "GAME";

/**
 * صوتُ كلّ نوعٍ وقناتُه على أندرويد (القاعدة ٢٥٣): عامٌّ لما يفعله الأصدقاء،
 * وصوتٌ للمحادثات، وصوتٌ لما يأتي من آثار نفسها. والملفّاتُ في بناء الجوّال؛
 * بناءٌ قديمٌ بلاها يُسمع صوتَ النظام في آبل وقناتَه الافتراضيّة في أندرويد.
 */
const SOUNDS = {
  general: { sound: "athr_general.wav", channelId: "general" },
  dm: { sound: "athr_dm.wav", channelId: "dm" },
  athar: { sound: "athr_athar.wav", channelId: "athar" },
} as const;
const SOUND_OF: Record<PushKind, keyof typeof SOUNDS> = {
  DM: "dm",
  FRIEND: "general",
  TAG: "general",
  REACTION: "general",
  COMMENT: "general",
  REPLY: "general",
  STORE: "athar",
  GRANT: "athar",
  MEMORY: "athar",
  NEARBY: "general",
  STORY: "general",
  NEWS: "athar",
  SUPPORT: "athar",
  SECURITY: "athar",
  GAME: "general",
};

/** أيُّ حقلٍ في `User` يحرس هذا النوع. */
const GATE: Record<PushKind, string | null> = {
  DM: "notifyDm",
  FRIEND: "notifyFriend",
  TAG: "notifyOnTag",
  REACTION: "notifyReaction",
  COMMENT: "notifyComment",
  REPLY: "notifyReplies",
  STORE: "notifyStoreNew",
  GRANT: null,
  MEMORY: "notifyMemories",
  NEARBY: "notifyNearby",
  STORY: null,
  NEWS: null,
  SUPPORT: null,
  SECURITY: null,
  GAME: null,
};

/**
 * هل نحن داخل وضعه الهادئ الآن؟
 *
 * الحسابُ بالدقائق من منتصف الليل، و`from > to` مدّةٌ تعبر منتصف الليل
 * (٢٢:٠٠ ← ٠٧:٠٠) وهي الحال الغالبة — فتُقرأ «بعد البداية **أو** قبل
 * النهاية» لا «بينهما».
 *
 * **والوقتُ وقتُ صاحبِ الجهاز لا وقتُ الخادم**: خادمٌ في فرانكفورت
 * يسكت الساعةَ العاشرة بتوقيته لا بتوقيت الرياض. فالإزاحة تُحفظ من
 * الجهاز وقت التسجيل — وحتى تُحفظ نستعمل توقيت الرياض (+٣)، فجمهورُ
 * التطبيق فيه.
 */
const RIYADH_OFFSET = 3 * 60;

export function inQuietHours(
  quietFrom: number | null,
  quietTo: number | null,
  now = new Date(),
): boolean {
  if (quietFrom === null || quietTo === null) return false;
  const minutes = (now.getUTCHours() * 60 + now.getUTCMinutes() + RIYADH_OFFSET) % 1440;
  return quietFrom > quietTo
    ? minutes >= quietFrom || minutes < quietTo
    : minutes >= quietFrom && minutes < quietTo;
}

export type PushMessage = {
  /** من يُنبَّه. */
  userId: string;
  kind: PushKind;
  title: string;
  body: string;
  /**
   * سطرٌ بين العنوان والمتن يقول عمّ الخبر — «على لحظة كذا» (القاعدة ٤٩٨). آبل ترسمه
   * `subtitle`، وأندرويد وهواوي بلا سطرٍ له فيُكتب أوّلَ المتن.
   */
  subtitle?: string;
  /** ما تفتحه الضغطة: مسارٌ في التطبيق. */
  path?: string;
  /**
   * صورةٌ تُرى حين يُضغط التنبيهُ مطوّلاً أو يُسحب (القاعدة ٣٨٨) — معرّفُ ملفٍّ يُرسل رابطاً
   * موقَّعاً. أندرويد يرسمها بنفسه، وآبل بامتداد خدمة التنبيهات في البناء.
   */
  image?: string | null;
  /**
   * تنبيهُ اللحظة (القاعدة ٤٦٠): «فيه أحد قريب منك» بعد ربع ساعة كذبٌ — صاحبُه مشى.
   * فيُرمى إن لم يصل في عشر دقائق بدل أن يصل متأخّراً حين يفتح الجهازُ الشبكة.
   */
  urgent?: boolean;
};

/**
 * يُرسل تنبيهاً واحداً — بعد ثلاثة أبواب: تفضيلُ النوع، والوضع الهادئ،
 * ووجودُ جهازٍ مسجّل.
 */
/** والنتيجةُ تُردّ لمن يكتبها في السجلّ — جرسٌ لم يصل يُعرف لماذا. */
export type PushOutcome = "sent" | "off" | "quiet" | "no-device" | "error" | "gone";

/** السطرُ الأوسط أوّلَ المتن حيث لا `subtitle`. */
function folded(message: PushMessage) {
  return message.subtitle ? `${message.subtitle}\n${message.body}` : message.body;
}

function richOf(mediaId: string | null | undefined) {
  const image = pushImageUrl(mediaId);
  return image ? { richContent: { image }, mutableContent: true } : null;
}

export async function push(message: PushMessage): Promise<PushOutcome> {
  try {
    /*
       وخبيئةُ الإشعارات تُنسى لصاحبها أوّلاً — قبل أبواب التفضيلات
       والوضع الهادئ: من أطفأ تنبيهَ التفاعلات ما زال يرى التفاعل في
       تبويبه، فالتبويبُ سجلٌّ لا جرس.
    */
    forgetNotifications(message.userId);

    const user = await prisma.user.findUnique({
      where: { id: message.userId },
      select: {
        notifyDm: true,
        notifyFriend: true,
        notifyOnTag: true,
        notifyReaction: true,
        notifyComment: true,
        notifyReplies: true,
        notifyStoreNew: true,
        notifyStoreDeals: true,
        notifyMemories: true,
        notifyNearby: true,
        quietFrom: true,
        quietTo: true,
        devices: { select: { token: true, platform: true } },
      },
    });
    if (!user) return "gone";

    const gate = GATE[message.kind];
    const allowed = gate ? (user as unknown as Record<string, boolean>)[gate] : true;
    if (allowed === false) return "off";
    if (inQuietHours(user.quietFrom, user.quietTo)) return "quiet";
    if (user.devices.length === 0) return "no-device";

    const badge = await badgeOf(message.userId);
    // جوّالاتُ هواوي بلا خدمات قوقل تمرّ بـPush Kit لا بخدمة Expo (القاعدة ٤٤٦).
    const hw = user.devices.filter((device) => device.platform === "huawei").map((device) => device.token);
    if (hw.length) {
      // كسولٌ: `huawei.ts` يقرأ البيئة، واختباراتُ الوضع الهادئ تستورد هذا الملفّ بلاها.
      const { pushHuawei } = await import("./huawei");
      await pushHuawei(hw, {
        title: message.title,
        body: folded(message),
        channelId: SOUNDS[SOUND_OF[message.kind]].channelId,
        data: message.path ? { path: message.path } : {},
        image: pushImageUrl(message.image),
        badge,
        urgent: message.urgent,
      });
    }
    const expo = user.devices.filter((device) => device.platform !== "huawei");
    if (expo.length === 0) return "sent";
    await deliver(
      expo.map((device) => ({
        to: device.token,
        title: message.title,
        ...(device.platform === "ios" && message.subtitle
          ? { subtitle: message.subtitle, body: message.body }
          : { body: folded(message) }),
        /*
          «عالية» صراحةً (القاعدة ٤٦٠): الافتراضيُّ عند Expo «default»، وهو على أندرويد
          أولويّةُ FCM العاديّة — يُؤجَّل في وضع توفير الطاقة حتى يستيقظ الجهاز، فكان
          التنبيهُ يصل بعد دقائق. وكلُّ ما يمرّ بـ`push()` فعلُ شخصٍ يخصّ صاحبه.
        */
        priority: "high",
        ...(message.urgent ? { ttl: 600 } : null),
        ...SOUNDS[SOUND_OF[message.kind]],
        ...(badge === null ? null : { badge }),
        data: message.path ? { path: message.path } : {},
        ...richOf(message.image),
      })),
    );
    return "sent";
  } catch (problem) {
    // تنبيهٌ لم يخرج لا يُسقط الفعل الذي معه.
    console.error("[push] تعذّر الإرسال", problem);
    return "error";
  }
}

/**
 * الرقمُ على أيقونة التطبيق: الإشعاراتُ التي لم تُقرأ والرسائلُ التي لم تُقرأ —
 * ما تعرضه النقطتان في الشريط السفليّ نفسه. آبل لا تعدّ بنفسها: رقمٌ لا يُرسل
 * مع التنبيه لا يظهر أصلاً، والتطبيقُ يضبطه وهو مفتوح (`useAppBadge`).
 * والفشلُ يردّ «لا رقم» فيبقى ما كان على الأيقونة ولا يسقط التنبيه.
 */
async function badgeOf(userId: string): Promise<number | null> {
  try {
    const { unreadCount } = await import("./dm");
    const [notes, dm] = await Promise.all([unseenCount(userId), unreadCount(userId)]);
    return notes + dm.unread;
  } catch {
    return null;
  }
}

/**
 * خبرٌ للجميع — صنفٌ جديد في المتجر.
 *
 * لا `push()` لكلّ حساب: ذاك استعلامٌ لكل واحد. هنا صفحاتٌ من خمسمئة
 * حسابٍ فتح التنبيه ولديه جهاز، يُستثنى منها من في وضعه الهادئ، وتُرسل
 * دفعاتٍ من مئة — أقصى ما تقبله خدمة Expo في الطلب الواحد.
 */
export async function broadcast(
  kind: PushKind,
  title: string,
  body: string,
  path?: string,
  /** حصرٌ إضافيّ — جرسٌ لميزةٍ في نسخة التطوير وحدها يُقرع لطاقمها (القاعدة ٣٣٥). */
  only?: Record<string, unknown>,
  /** ما يُحمل مع المسار — معرّفُ تنبيه المشرف (القاعدة ٣٦٣). */
  extra?: Record<string, unknown>,
  /** صورةُ التنبيه الموسَّع (القاعدة ٤١٨): صورةُ الصنف أو الملصق أو تنبيه المشرف. */
  image?: string | null,
): Promise<number> {
  // رابطٌ واحدٌ للدفعة كلّها: موقَّعٌ يومين، والإرسالُ ينتهي قبله بكثير.
  const rich = richOf(image);
  // التبويبُ يُشتقّ من القاعدة، وخبيئتُه لا تعرف بالخبر حتى تُنسى.
  forgetAllNotifications();

  let cursor: string | undefined;
  let sent = 0;
  for (;;) {
    const users = await prisma.user.findMany({
      where: { ...(GATE[kind] ? { [GATE[kind]!]: true } : null), ...only, devices: { some: {} } },
      select: { id: true, quietFrom: true, quietTo: true, devices: { select: { token: true, platform: true } } },
      orderBy: { id: "asc" },
      take: 500,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    if (users.length === 0) break;
    cursor = users[users.length - 1].id;

    const awake = users.filter((user) => !inQuietHours(user.quietFrom, user.quietTo));
    const hw = awake.flatMap((user) =>
      user.devices.filter((device) => device.platform === "huawei").map((device) => device.token),
    );
    if (hw.length) {
      const { pushHuawei } = await import("./huawei");
      await pushHuawei(hw, {
        title,
        body,
        channelId: SOUNDS[SOUND_OF[kind]].channelId,
        data: { ...(path ? { path } : {}), ...extra },
        image: pushImageUrl(image),
      });
    }
    const messages = awake
      .flatMap((user) =>
        user.devices.filter((device) => device.platform !== "huawei").map((device) => ({
          to: device.token,
          title,
          body,
          ...SOUNDS[SOUND_OF[kind]],
          data: { ...(path ? { path } : {}), ...extra },
          ...rich,
        })),
      );
    for (let index = 0; index < messages.length; index += 100) {
      await deliver(messages.slice(index, index + 100)).catch((problem) =>
        console.error("[push] دفعةٌ لم تخرج", problem),
      );
    }
    sent += messages.length + hw.length;
    if (users.length < 500) break;
  }
  return sent;
}

type Ticket = { status: string; message?: string; details?: { error?: string } };

/** يرسل الدفعة ويمسح ما ردّته الخدمةُ «جهازٌ لم يعد مسجّلاً». */
async function deliver(messages: Record<string, unknown>[]): Promise<Ticket[]> {
  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(messages),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    console.error("[push] ردّت الخدمة", response.status, text.slice(0, 500));
    return [{ status: "error", message: `HTTP ${response.status} ${text.slice(0, 200)}` }];
  }

  const payload = (await response.json()) as { data?: Ticket[] };

  /*
     كلُّ تذكرةٍ خاطئة تُكتب في السجلّ باسمها: `InvalidCredentials` تعني
     مفتاح APNs غير مرفوعٍ لهذا المعرّف، و`MismatchSenderId` مفتاح FCM.
     وكانت تُبلع كلُّها إلا «غير مسجّل»، فلا يُعرف لماذا لم يصل شيء.
  */
  for (const ticket of payload.data ?? []) {
    if (ticket.status !== "ok") {
      console.error("[push] رُفضت", ticket.details?.error ?? "", ticket.message ?? "");
    }
  }

  /*
     الرمزُ يموت حين يُحذف التطبيق أو تُلغى صلاحيتُه، والخدمةُ تقولها
     `DeviceNotRegistered`. ومن لا يمسحه يُرسل إلى العدم كلَّ مرّة.
  */
  const dead = (payload.data ?? [])
    .map((row, index) =>
      row.details?.error === "DeviceNotRegistered" ? String(messages[index]?.to ?? "") : "",
    )
    .filter(Boolean);

  if (dead.length) {
    await prisma.deviceToken.deleteMany({ where: { token: { in: dead } } });
  }
  return payload.data ?? [];
}

/** تسجيلُ جهازٍ لصاحب الجلسة — والرمزُ ينتقل إليه إن كان لغيره. */
export async function registerDevice(userId: string, token: string, platform: string) {
  await prisma.deviceToken.upsert({
    where: { token },
    create: { userId, token, platform },
    update: { userId, platform, seenAt: new Date() },
  });
  return { ok: true };
}

/** نزعُ الجهاز عند الخروج: من خرج لا تصله تنبيهاتُ حسابه. */
export async function forgetDevice(userId: string, token: string) {
  await prisma.deviceToken.deleteMany({ where: { token, userId } });
  return { ok: true };
}
