import { useState } from "react";
import { Pressable, Share, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { SITE_URL, hasSite } from "@athar/shared";
import { Text } from "./type";
import { ShareIcon, UserPlusIcon } from "./icons";
import { ShareProfileSheet } from "./share-profile";
import { api } from "../lib/api";
import { ar } from "../lib/format";
import { useSession } from "../lib/session";
import { colors } from "../theme/tokens";

type Status = { enabled: boolean; every: number; coins: number; qualified: number; left: number };

/**
 * «ادعُ أصحابك» تحت الغلاف فوق اللحظات (القاعدة ٥٥٥) — **بقرار المالك**، بدل «الرمز والرابط» في
 * نافذة «إضافة صديق». الزرُّ يرسل رابطك بمشاركة النظام، وقرصُ الأيقونة يفتح الرمزَ والرابط معاً
 * (القاعدة ٨٧) لمن يقف أمامك. وسطرُ الأسفل برنامجُ الدعوات بشرطه الحقيقيّ (القاعدة ٢٤٣) — يُحسب
 * المدعوُّ حين ينشر أوّل لحظةٍ من جواله، لا بفتح الرابط — وموقوفاً من اللوحة لا سطر.
 */
export function InviteCard() {
  const me = useSession((s) => s.me);
  const [qr, setQr] = useState(false);
  const status = useQuery({ queryKey: ["invites"], queryFn: () => api<Status>("/v1/invites") });
  if (!me) return null;
  const url = hasSite() ? `${SITE_URL}/u/${me.memberNo}` : null;
  const message = url
    ? `تعال آثار، نشوف لحظات بعض 🤍\nملفي: ${url}`
    : `تعال آثار، نشوف لحظات بعض — عضويتي رقم ${ar(me.memberNo)}`;
  const s = status.data;
  const done = s?.enabled ? s.qualified % s.every : 0;

  // صفٌّ واحد (القاعدة ٥٧٤) — **بقرار المالك**: كانت عنواناً وفقرةً وزرّاً عريضاً. والسطرُ الثاني شرطُ
  // برنامج الدعوات كما في اللوحة (`every` و`coins` من `/v1/invites`)، وموقوفاً سطرٌ يدعو بلا وعد.
  return (
    <View
      style={{
        marginHorizontal: 4,
        marginTop: 12,
        marginBottom: 6,
        paddingHorizontal: 12,
        paddingVertical: 10,
        borderRadius: 18,
        backgroundColor: colors.card,
        borderWidth: 1,
        borderColor: colors.line,
        gap: 8,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="رمزك ورابطك"
          onPress={() => setQr(true)}
          style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.chip, alignItems: "center", justifyContent: "center" }}
        >
          <UserPlusIcon size={18} color={colors.clay} />
        </Pressable>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ color: colors.ink, fontSize: 14.5, fontWeight: "800" }}>ادعُ أصحابك</Text>
          <Text numberOfLines={2} style={{ color: colors.muted, fontSize: 12, lineHeight: 18 }}>
            {s?.enabled
              ? `ادعُ ${ar(s.every)} يسجّلون من رابطك وينشرون أوّل لحظة = ${ar(s.coins)} نقطة`
              : "آثار أحلى مع أصحابك — أرسل لهم رابطك"}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => void Share.share({ message })}
          style={({ pressed }) => ({
            height: 34,
            paddingHorizontal: 12,
            borderRadius: 17,
            backgroundColor: colors.clay,
            opacity: pressed ? 0.85 : 1,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
          })}
        >
          <ShareIcon size={15} color={colors.onBrand} />
          <Text style={{ color: colors.onBrand, fontSize: 13, fontWeight: "800" }}>أرسل رابطي</Text>
        </Pressable>
      </View>

      {s?.enabled ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: colors.line, overflow: "hidden" }}>
            <View style={{ width: `${Math.round((done / Math.max(s.every, 1)) * 100)}%`, height: 5, borderRadius: 3, backgroundColor: colors.clay }} />
          </View>
          <Text style={{ color: colors.muted, fontSize: 11.5, fontWeight: "700" }}>
            {ar(done)} من {ar(s.every)}
          </Text>
        </View>
      ) : null}

      {qr ? <ShareProfileSheet name={me.name} memberNo={me.memberNo} onClose={() => setQr(false)} /> : null}
    </View>
  );
}
