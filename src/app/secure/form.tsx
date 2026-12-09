"use client";

import { useActionState } from "react";
import { secureAccount } from "./actions";

export function SecureForm({ token }: { token: string }) {
  const [state, act, pending] = useActionState(secureAccount, {});

  if (state.done) {
    return (
      <div className="rounded-2xl border border-line bg-card p-5 text-center">
        <p className="text-[15px] font-bold">أُخرجت كلُّ الأجهزة من حسابك</p>
        <p className="mt-2 text-[13px] leading-relaxed text-muted">
          أرسلنا إلى بريدك رابطاً لتغيير كلمة المرور — غيّرها الآن، ثمّ ادخل من جديد. وإن دخلت بقوقل أو آبل
          فغيّر كلمة مرورك هناك أيضاً.
        </p>
      </div>
    );
  }

  return (
    <form action={act} className="flex flex-col gap-3">
      <input type="hidden" name="token" value={token} />
      <button
        type="submit"
        disabled={pending}
        className="rounded-2xl bg-[var(--color-live)] py-3.5 text-[15px] font-bold text-white disabled:opacity-60"
      >
        {pending ? "لحظة…" : "أخرج كل الأجهزة وأمّن حسابي"}
      </button>
      {state.error ? <p className="text-center text-[13px] text-[var(--color-live)]">{state.error}</p> : null}
    </form>
  );
}
