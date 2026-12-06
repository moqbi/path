import { create } from "zustand";
import type { MentionPerson } from "./mentions";

/**
 * «رد» تحت التعليق (القاعدة ٥٢٤): يكتب «@فلان » في حقل التعليق ويُرسَل الردُّ تحت تعليقه.
 * الحقلُ في صفحة اللحظة، فالضغطةُ من الخطّ الزمنيّ تفتح اللحظة وتترك الردَّ هنا لتأخذه.
 */
export const useReplyDraft = create<{ draft: { momentId: string; person: MentionPerson; at: number } | null }>(() => ({
  draft: null,
}));

export function startReply(momentId: string, person: MentionPerson) {
  useReplyDraft.setState({ draft: { momentId, person, at: Date.now() } });
}
