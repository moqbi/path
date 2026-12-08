import { Image, Modal, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "./type";
import { ORIENTATIONS } from "../lib/stage";
import { colors } from "../theme/tokens";

export type PickedPhoto = { uri: string; mimeType?: string | null; width: number; height: number };

/**
 * معاينةُ الصورة قبل إرسالها في المحادثة (القاعدة ٥٣٣) — **بقرار المالك**: صورةٌ من الألبوم
 * كانت تخرج بمجرّد اختيارها، فلا يُرى خطأُ الاختيار إلا بعد أن يقرأه الطرفُ الآخر.
 * الصورةُ بملء الشاشة بنسبتها، وتحتها «إلغاء» و«إرسال».
 */
export function PhotoConfirm({
  photo,
  onCancel,
  onSend,
}: {
  photo: PickedPhoto | null;
  onCancel: () => void;
  onSend: (photo: PickedPhoto) => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={photo != null} animationType="fade" transparent supportedOrientations={ORIENTATIONS} onRequestClose={onCancel}>
      <View style={{ flex: 1, backgroundColor: "#000", paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 }}>
        {photo ? <Image source={{ uri: photo.uri }} style={{ flex: 1 }} resizeMode="contain" /> : <View style={{ flex: 1 }} />}
        <View style={{ flexDirection: "row", gap: 12, paddingHorizontal: 20, paddingTop: 16 }}>
          <Pressable
            onPress={onCancel}
            style={{ flex: 1, height: 52, borderRadius: 14, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "rgba(255,255,255,.35)" }}
          >
            <Text style={{ color: "#fff", fontSize: 14.5, fontWeight: "600" }}>إلغاء</Text>
          </Pressable>
          <Pressable
            onPress={() => photo && onSend(photo)}
            style={{ flex: 1, height: 52, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.clay }}
          >
            <Text style={{ color: colors.onBrand, fontSize: 14.5, fontWeight: "700" }}>إرسال</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
