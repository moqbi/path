"use client";

import { TABS, type TabKey } from "./shared";

/** التبويبات — قرصٌ واحد والمختارُ بلون اللمسة، كالتطبيق. */
export function Tabs({ value, onChange }: { value: TabKey; onChange: (key: TabKey) => void }) {
  return (
    <div role="tablist" className="flex gap-1 rounded-[18px] border border-line bg-card p-1">
      {TABS.map((one) => {
        const active = one.key === value;
        return (
          <button
            key={one.key}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(one.key)}
            className="flex min-h-[38px] flex-1 items-center justify-center whitespace-nowrap rounded-[14px] px-1 text-[12.5px]"
            style={{
              background: active ? "var(--color-clay)" : "transparent",
              color: active ? "var(--color-on-brand)" : "var(--color-muted)",
              fontWeight: active ? 700 : 500,
            }}
          >
            {one.name}
          </button>
        );
      })}
    </div>
  );
}
