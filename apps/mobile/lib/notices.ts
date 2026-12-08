import { useQuery } from "@tanstack/react-query";
import { api } from "./api";

export type Notices = {
  banner: { text: string; bg: string; fg: string } | null;
  rate: { title: string; text: string; button: string; mediaId: string | null } | null;
};

/**
 * ما يُضبط من اللوحة لكلّ مستخدم (القاعدة ٥٣٢): شريطُ التنبيه وبطاقةُ التقييم. يُسأل
 * كلَّ دقيقتين والتطبيقُ مفتوح فيظهر الشريطُ ويختفي بلا إعادة فتح. وخادمٌ قديمٌ يردّ ٤٠٤
 * فلا شريطَ ولا بطاقة.
 */
export function useNotices() {
  return useQuery({
    queryKey: ["notices"],
    queryFn: () => api<Notices>("/v1/site/notices"),
    staleTime: 60_000,
    refetchInterval: 120_000,
    retry: false,
  });
}

export async function fetchNotices(): Promise<Notices | null> {
  try {
    return await api<Notices>("/v1/site/notices");
  } catch {
    return null;
  }
}
