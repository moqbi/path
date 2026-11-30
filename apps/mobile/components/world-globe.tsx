import { useEffect, useRef } from "react";
import { Animated, Easing, Pressable, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Circle, Defs, Path, Pattern, RadialGradient, Rect, Stop } from "react-native-svg";
import { Text } from "./type";
import { CrownIcon } from "./icons";
import { useStill } from "./login-scene";

/**
 * كرةُ «اكتشف العالم» (القاعدة ٥٠٤): قرصٌ مائلٌ تدور فيه قارّاتٌ منقّطةٌ بالكهرمانيّ، وفوقها لمعةٌ
 * وظلّ. والدورانُ إزاحةٌ أفقيّةٌ لشريطٍ مكرّر على الخيط الأصليّ — لا دورانٌ ثلاثيّ يتشابك على آبل.
 * ومن طلب «قلّل الحركة» يراها ساكنة.
 */

const LAND =
  "M8 30q12-14 30-8t20 18-14 22-26 0-10-32zM70 18q20-8 34 4t-4 26-24 10-6-40zM120 40q14-10 28 0t8 28-26 10-10-38zM162 20q18-6 28 10t-10 20-22-8 4-22zM40 70q10-6 22 2t-2 18-20-4z";

function Land({ width, height }: { width: number; height: number }) {
  return (
    <Svg width={width} height={height} viewBox="0 0 200 100" preserveAspectRatio="none">
      <Defs>
        <Pattern id="dots" width="3.2" height="3.2" patternUnits="userSpaceOnUse">
          <Circle cx="1.6" cy="1.6" r="0.75" fill="#F6B93B" fillOpacity={0.85} />
        </Pattern>
      </Defs>
      <Path d={LAND} fill="url(#dots)" />
    </Svg>
  );
}

export function WorldGlobe({ size = 104 }: { size?: number }) {
  const still = useStill();
  const spin = useRef(new Animated.Value(0)).current;
  // الشريطُ ضعفُ القطر، وفيه نسختان: الأولى تخرج والثانية تحلّ محلّها فلا يُرى طرف.
  const strip = size * 2;

  useEffect(() => {
    if (still) return;
    const loop = Animated.loop(
      Animated.timing(spin, { toValue: 1, duration: 16000, easing: Easing.linear, useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [spin, still]);

  const shift = spin.interpolate({ inputRange: [0, 1], outputRange: [0, -strip] });
  return (
    <View
      style={{
        width: size,
        height: size,
        transform: [{ rotate: "-14deg" }],
        shadowColor: "#F6B93B",
        shadowOpacity: 0.28,
        shadowRadius: 18,
        shadowOffset: { width: 0, height: 0 },
      }}
    >
      <View style={{ width: size, height: size, borderRadius: size / 2, overflow: "hidden", backgroundColor: "#12313c" }}>
        <Svg width={size} height={size} style={{ position: "absolute" }}>
          <Defs>
            <RadialGradient id="sea" cx="35%" cy="30%" r="75%">
              <Stop offset="0" stopColor="#2f6b7a" />
              <Stop offset="0.6" stopColor="#12313c" />
              <Stop offset="1" stopColor="#0a1b22" />
            </RadialGradient>
          </Defs>
          <Rect width={size} height={size} fill="url(#sea)" />
        </Svg>
        <Animated.View style={{ position: "absolute", left: 0, top: 0, flexDirection: "row", direction: "ltr", transform: [{ translateX: shift }] }}>
          <Land width={strip} height={size} />
          <Land width={strip} height={size} />
        </Animated.View>
        <Svg width={size} height={size} style={{ position: "absolute" }}>
          <Defs>
            <RadialGradient id="shine" cx="30%" cy="25%" r="60%">
              <Stop offset="0" stopColor="#fff" stopOpacity={0.24} />
              <Stop offset="0.5" stopColor="#fff" stopOpacity={0} />
            </RadialGradient>
            <RadialGradient id="shade" cx="35%" cy="30%" r="70%">
              <Stop offset="0.6" stopColor="#000" stopOpacity={0} />
              <Stop offset="1" stopColor="#000" stopOpacity={0.55} />
            </RadialGradient>
          </Defs>
          <Rect width={size} height={size} fill="url(#shade)" />
          <Rect width={size} height={size} fill="url(#shine)" />
        </Svg>
      </View>
    </View>
  );
}

/**
 * الشريطُ الذهبيّ (القاعدة ٥٠٤) برسم المالك: كبسولةٌ داكنة بحدٍّ ذهبيّ يتوهّج، والتاجُ في طرف البداية،
 * ثمّ «مشترك آثار+ يتمتع بميزات إضافية في اكتشف العالم» وفي الطرف الآخر «معرفة المزيد». ولمعةٌ تعبره
 * ثلاثاً ثمّ يسكن (القاعدة ٣٢٩).
 */
export function PlusBanner({ plus, onPress }: { plus: boolean; onPress: () => void }) {
  const still = useStill();
  const sweep = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (still) return;
    const run = Animated.loop(
      Animated.sequence([
        Animated.delay(900),
        Animated.timing(sweep, { toValue: 1, duration: 1600, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(sweep, { toValue: 0, duration: 0, useNativeDriver: true }),
      ]),
      { iterations: 3 },
    );
    run.start();
    return () => run.stop();
  }, [sweep, still]);

  const shift = sweep.interpolate({ inputRange: [0, 1], outputRange: [-140, 420] });
  return (
    <View
      style={{
        alignSelf: "stretch",
        marginTop: 16,
        borderRadius: 28,
        shadowColor: "#F6B93B",
        shadowOpacity: 0.35,
        shadowRadius: 14,
        shadowOffset: { width: 0, height: 0 },
        elevation: 6,
      }}
    >
      <LinearGradient
        colors={["#8a6418", "#F6C766", "#fff1c4", "#F6C766", "#8a6418"]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={{ borderRadius: 28, padding: 1.5 }}
      >
        <View
          style={{ borderRadius: 27, overflow: "hidden", backgroundColor: "#0d1b2b" }}
        >
          <LinearGradient
            colors={["rgba(246,185,59,.10)", "rgba(13,27,43,0)", "rgba(246,185,59,.08)"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}
          />
          <Animated.View
            pointerEvents="none"
            style={{ position: "absolute", top: -10, bottom: -10, left: 0, width: 70, transform: [{ translateX: shift }, { rotate: "18deg" }] }}
          >
            <LinearGradient
              colors={["rgba(255,241,196,0)", "rgba(255,241,196,.22)", "rgba(255,241,196,0)"]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={{ flex: 1 }}
            />
          </Animated.View>
          <Pressable
            accessibilityRole="button"
            onPress={onPress}
            style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 11, paddingHorizontal: 12 }}
          >
            <CrownIcon size={22} color="#F6B93B" />
            {/* سطرٌ واحد (القاعدة ٥٠٥): يصغر الخطُّ ليتّسع ولا يلتفّ. */}
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={{ flex: 1, color: "#fff", fontSize: 12, fontWeight: "700" }}>
              {plus ? (
                <>
                  مزايا آثار+ <Text style={{ color: "#F6C766", fontSize: 12, fontWeight: "700" }}>مفعّلة لك</Text> في اكتشف العالم
                </>
              ) : (
                <>
                  مشترك آثار+ <Text style={{ color: "#F6C766", fontSize: 12, fontWeight: "700" }}>يتمتع بميزات إضافية</Text> في اكتشف العالم
                </>
              )}
            </Text>
            <Text numberOfLines={1} style={{ color: "#fff", fontSize: 11.5, fontWeight: "700" }}>‹ معرفة المزيد</Text>
          </Pressable>
        </View>
      </LinearGradient>
    </View>
  );
}
