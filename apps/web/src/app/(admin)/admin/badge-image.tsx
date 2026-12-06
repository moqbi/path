"use client";

import { setBadgeImage } from "@/app/actions";
import { ImagePicker } from "@/components/image-picker";
import { CameraIcon } from "@/components/icons";

/** صورةُ الشارة (القاعدة ٥٢٣): PNG بشفافيّته حتى ٤٨٠ — قرصٌ بجانب الاسم ونافذتُها. */
export function BadgeImage({ id, hasImage }: { id: string; hasImage: boolean }) {
  return (
    <ImagePicker
      label="صورة الشارة"
      maxSize={480}
      keepAlpha
      accept="image/png,image/webp,image/jpeg"
      onPicked={async (file, width, height) => {
        const data = new FormData();
        data.set("image", file);
        data.set("width", String(width));
        data.set("height", String(height));
        return setBadgeImage(id, data);
      }}
      className="grow"
    >
      <span
        className="flex items-center justify-center gap-2 rounded-xl border border-line bg-card text-[12.5px] font-semibold text-ink-2"
        style={{ height: 42 }}
      >
        <CameraIcon size={15} />
        {hasImage ? "غيّر الصورة" : "ارفع صورة الشارة"}
      </span>
    </ImagePicker>
  );
}
