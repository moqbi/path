import { useEffect, useState } from "react";
import { View, type TextStyle } from "react-native";
import { Text, TextInput } from "./type";

/**
 * تاريخُ الميلاد (القاعدة ٥٠١): يومٌ وشهرٌ وسنة أرقاماً — حقلٌ واحدٌ حرٌّ يقبل «٣١/٢» ويُفهم
 * بطريقين. والقيمةُ «YYYY-MM-DD» أو فارغة ما لم تكتمل، والخادمُ يفحصها ويحسب العمرَ منها.
 */
export function BirthFields({
  onChange,
  fieldStyle,
  labelColor,
  placeholderColor,
}: {
  onChange: (value: string) => void;
  fieldStyle: TextStyle;
  labelColor: string;
  placeholderColor: string;
}) {
  const [day, setDay] = useState("");
  const [month, setMonth] = useState("");
  const [year, setYear] = useState("");

  useEffect(() => {
    const toLatin = (value: string) => value.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
    const [d, m, y] = [toLatin(day), toLatin(month), toLatin(year)];
    const ok = /^\d{1,2}$/.test(d) && /^\d{1,2}$/.test(m) && /^\d{4}$/.test(y);
    onChange(ok ? `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}` : "");
  }, [day, month, year, onChange]);

  const box = (value: string, set: (v: string) => void, placeholder: string, max: number, flex: number) => (
    <TextInput
      style={[fieldStyle, { flex, textAlign: "center" }]}
      value={value}
      onChangeText={(text) => set(text.replace(/[^0-9٠-٩]/g, "").slice(0, max))}
      placeholder={placeholder}
      placeholderTextColor={placeholderColor}
      keyboardType="number-pad"
      maxLength={max}
    />
  );

  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontSize: 12, color: labelColor }}>تاريخ ميلادك — للتأكد من أهليتك، ولا يظهر لأحد</Text>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {box(day, setDay, "اليوم", 2, 1)}
        {box(month, setMonth, "الشهر", 2, 1)}
        {box(year, setYear, "السنة", 4, 1.4)}
      </View>
    </View>
  );
}
