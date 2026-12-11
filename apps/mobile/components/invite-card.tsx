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

  return (
    <View
      style={{
        marginHorizontal: 4,
        marginTop: 14,
        marginBottom: 6,
        padding: 16,
        borderRadius: 22,
        backgroundColor: colors.card,
        borderWidth: 1,
        borderColor: colors.line,
        gap: 14,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="رمزك ورابطك"
          onPress={() => setQr(true)}
          style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: colors.chip, alignItems: "center", justifyContent: "center" }}
        >
          <UserPlusIcon size={24} color={colors.clay} />
        </Pressable>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <Text style={{ color: colors.ink, fontSize: 19, fontWeight: "800" }}>ادعُ أصحابك</Text>
          <Text style={{ color: colors.ink2, fontSize: 14, lineHeight: 23 }}>
            آثار أحلى مع أصحابك. أرسل لهم رابطك يحملون التطبيق ويضيفونك، وتشوفون لحظات بعض هنا.
          </Text>
        </View>
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={() => void Share.share({ message })}
        style={({ pressed }) => ({
          height: 52,
          borderRadius: 26,
          backgroundColor: colors.clay,
          opacity: pressed ? 0.85 : 1,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 10,
        })}
      >
        <ShareIcon size={20} color={colors.onBrand} />
        <Text style={{ color: colors.onBrand, fontSize: 16, fontWeight: "800" }}>أرسل رابطي</Text>
      </Pressable>

      {s?.enabled ? (
        <Text style={{ color: colors.muted, fontSize: 12.5, lineHeight: 20 }}>
          كل {ar(s.every)} يسجّلون من رابطك وينشرون أوّل لحظة = {ar(s.coins)} نقطة لك · {ar(done)} من {ar(s.every)}
        </Text>
      ) : null}

      {qr ? <ShareProfileSheet name={me.name} memberNo={me.memberNo} onClose={() => setQr(false)} /> : null}
    </View>
  );
}
