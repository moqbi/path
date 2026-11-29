import { useEffect, useMemo, useState } from "react";
import { FlatList, Modal, Pressable, View, type TextStyle } from "react-native";
import { Text } from "./type";
import { ORIENTATIONS } from "../lib/stage";
import { ar } from "../lib/format";

/**
 * تاريخُ الميلاد (القاعدة ٥٠١) **اختيارٌ لا كتابة** (القاعدة ٥٠٢): يومٌ وشهرٌ وسنة، كلٌّ زرٌّ يفتح
 * قائمته — حقلٌ يُكتب يقبل «٣١/٢» و«٢٠٢٧». والقيمةُ «YYYY-MM-DD» أو فارغةٌ ما لم تكتمل، والخادمُ
 * يفحصها ويحسب العمرَ منها. وأيّامُ الشهر تتبع الشهرَ والسنة، فلا يُختار ٣٠ فبراير.
 */

const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

type Part = "day" | "month" | "year";

function daysIn(month: number | null, year: number | null): number {
  if (!month) return 31;
  return new Date(Date.UTC(year ?? 2000, month, 0)).getUTCDate();
}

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
  const [day, setDay] = useState<number | null>(null);
  const [month, setMonth] = useState<number | null>(null);
  const [year, setYear] = useState<number | null>(null);
  const [open, setOpen] = useState<Part | null>(null);

  // يومٌ لا يتّسع له الشهرُ الجديد يُمحى ولا يُقصّ: من اختار ٣١ ثمّ فبراير يختار يومه من جديد.
  useEffect(() => {
    if (day && day > daysIn(month, year)) setDay(null);
  }, [day, month, year]);

  useEffect(() => {
    onChange(
      day && month && year ? `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}` : "",
    );
  }, [day, month, year, onChange]);

  const options = useMemo(() => {
    if (open === "day") return Array.from({ length: daysIn(month, year) }, (_, i) => ({ value: i + 1, label: ar(i + 1) }));
    if (open === "month") return MONTHS.map((label, i) => ({ value: i + 1, label }));
    if (open === "year") {
      const now = new Date().getUTCFullYear();
      return Array.from({ length: 101 }, (_, i) => ({ value: now - i, label: ar(now - i) }));
    }
    return [];
  }, [open, month, year]);

  const current = open === "day" ? day : open === "month" ? month : year;
  const pick = (value: number) => {
    if (open === "day") setDay(value);
    else if (open === "month") setMonth(value);
    else if (open === "year") setYear(value);
    setOpen(null);
  };

  const ink = (fieldStyle.color as string) ?? "#fff";
  const box = (part: Part, shown: string | null, placeholder: string, flex: number) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={placeholder}
      onPress={() => setOpen(part)}
      style={[fieldStyle as object, { flex, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 }]}
    >
      <Text style={{ color: shown ? ink : placeholderColor, fontSize: (fieldStyle.fontSize as number) ?? 16, fontWeight: shown ? "700" : "400" }}>
        {shown ?? placeholder}
      </Text>
      <Text style={{ color: placeholderColor, fontSize: 11 }}>▾</Text>
    </Pressable>
  );

  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontSize: 12, color: labelColor }}>تاريخ ميلادك — للتأكد من أهليتك، ولا يظهر لأحد</Text>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {box("day", day ? ar(day) : null, "اليوم", 1)}
        {box("month", month ? MONTHS[month - 1] : null, "الشهر", 1.3)}
        {box("year", year ? ar(year) : null, "السنة", 1.2)}
      </View>

      <Modal visible={open !== null} transparent animationType="fade" supportedOrientations={ORIENTATIONS} onRequestClose={() => setOpen(null)}>
        <Pressable onPress={() => setOpen(null)} style={{ flex: 1, backgroundColor: "rgba(6,12,18,.55)", alignItems: "center", justifyContent: "center", padding: 28 }}>
          <Pressable
            onPress={() => {}}
            style={{ width: "100%", maxWidth: 340, maxHeight: "70%", borderRadius: 22, backgroundColor: "#FBF8F2", paddingVertical: 14, overflow: "hidden" }}
          >
            <Text style={{ color: "#16212B", fontSize: 16, fontWeight: "800", textAlign: "center", marginBottom: 8 }}>
              {open === "day" ? "اليوم" : open === "month" ? "الشهر" : "سنة الميلاد"}
            </Text>
            <FlatList
              data={options}
              keyExtractor={(item) => String(item.value)}
              numColumns={open === "month" ? 2 : open === "day" ? 5 : 3}
              key={open ?? "none"}
              contentContainerStyle={{ paddingHorizontal: 12, gap: 6 }}
              columnWrapperStyle={{ gap: 6 }}
              initialScrollIndex={open === "year" && !year ? 6 : undefined}
              getItemLayout={open === "year" ? (_, index) => ({ length: 50, offset: 50 * index, index }) : undefined}
              renderItem={({ item }) => {
                const on = item.value === current;
                return (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => pick(item.value)}
                    style={{ flex: 1, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: on ? "#16212B" : "#EFE9DD" }}
                  >
                    <Text style={{ color: on ? "#F6B93B" : "#16212B", fontSize: 15, fontWeight: on ? "800" : "600" }}>{item.label}</Text>
                  </Pressable>
                );
              }}
            />
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}
