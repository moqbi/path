"use client";

import { GAME_SLOT_LABEL, type GameSlot } from "@athar/shared";
import { useState } from "react";
import { clearGameAsset, setGameAsset, setGameMusic } from "@/app/actions";
import { ImagePicker } from "@/components/image-picker";
import { CameraIcon } from "@/components/icons";

/**
 * تصميمُ اللعبة (القاعدة ٥٥٩): لكلّ خانةٍ صورتُها — تُرفع فتتبدّل في الطاولة خلال دقيقة بلا نشر نسخة،
 * وتُزال فتعود الطاولةُ إلى رسم «ليل آثار».
 */
export function GameAssets({ kind, slots, current }: { kind: string; slots: GameSlot[]; current: Record<string, string> }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {slots.map((slot) => {
        const meta = GAME_SLOT_LABEL[slot];
        const mediaId = current[slot];
        if (slot === "music") return <MusicSlot key={slot} kind={kind} mediaId={mediaId} />;
        return (
          <div key={slot} className="flex items-center gap-3 rounded-xl border border-line p-3">
            <span
              className="grid shrink-0 place-items-center overflow-hidden rounded-lg border border-line"
              style={{ width: 54, height: 54, background: "#0E1A24" }}
            >
              {mediaId ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/api/media/${mediaId}`} alt="" style={{ width: "100%", height: "100%", objectFit: slot === "table" ? "cover" : "contain" }} />
              ) : (
                <span className="text-[10px] text-muted">الأصل</span>
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-bold">{meta.name}</span>
              <span className="block text-[11px] leading-relaxed text-muted">{meta.hint}</span>
              <span className="mt-1.5 flex gap-2">
                <ImagePicker
                  label={meta.name}
                  maxSize={meta.size}
                  keepAlpha={meta.alpha}
                  accept="image/png,image/webp,image/jpeg"
                  onPicked={async (file, width, height) => {
                    const data = new FormData();
                    data.set("image", file);
                    data.set("width", String(width));
                    data.set("height", String(height));
                    return setGameAsset(kind, slot, data);
                  }}
                >
                  <span className="flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1 text-[11.5px] font-semibold">
                    <CameraIcon size={13} />
                    {mediaId ? "غيّر" : "ارفع"}
                  </span>
                </ImagePicker>
                {mediaId ? (
                  <form action={clearGameAsset.bind(null, kind, slot)}>
                    <button type="submit" className="rounded-lg px-2 py-1 text-[11.5px] text-muted">أزل</button>
                  </form>
                ) : null}
              </span>
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** موسيقى اللعبة (القاعدة ٥٦٠): ملفٌّ يُسمع هنا قبل أن يصل الطاولة، ويُزال فتعود الموسيقى المولَّدة. */
function MusicSlot({ kind, mediaId }: { kind: string; mediaId?: string }) {
  const meta = GAME_SLOT_LABEL.music;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line p-3 sm:col-span-2">
      <span className="text-[13px] font-bold">{meta.name}</span>
      <span className="text-[11px] leading-relaxed text-muted">{meta.hint}</span>
      {mediaId ? <audio controls src={`/api/media/${mediaId}`} className="w-full" /> : <span className="text-[11.5px] text-muted">الآن: الموسيقى المولَّدة الحماسيّة</span>}
      <span className="flex items-center gap-2">
        <label className="cursor-pointer rounded-lg border border-line px-2.5 py-1 text-[11.5px] font-semibold">
          {busy ? "يُرفع…" : mediaId ? "غيّر الملف" : "ارفع ملفاً"}
          <input
            type="file"
            accept="audio/mpeg,audio/mp4,audio/x-m4a,.mp3,.m4a"
            className="hidden"
            disabled={busy}
            onChange={async (event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              setBusy(true);
              setError(null);
              const data = new FormData();
              data.set("audio", file);
              setError(await setGameMusic(kind, data));
              setBusy(false);
            }}
          />
        </label>
        {mediaId ? (
          <form action={clearGameAsset.bind(null, kind, "music")}>
            <button type="submit" className="rounded-lg px-2 py-1 text-[11.5px] text-muted">أزل</button>
          </form>
        ) : null}
        {error ? <span className="text-[11.5px]" style={{ color: "var(--color-live)" }}>{error}</span> : null}
      </span>
    </div>
  );
}
