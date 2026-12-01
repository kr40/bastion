"use client";

/** An on/off switch with its label. The whole row is clickable. */
export function Switch({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="group flex w-full items-center justify-between gap-4 rounded-control py-2 text-left"
    >
      <span>
        <span className="block text-small font-semibold">{label}</span>
        {hint && <span className="block text-caption text-ink-soft">{hint}</span>}
      </span>
      <span
        aria-hidden
        className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${checked ? "bg-brass" : "bg-line-strong"}`}
      >
        <span
          className={`absolute top-0.5 size-5 rounded-full shadow-[var(--shadow-xs)] transition-transform duration-150 ${
            checked ? "translate-x-[18px]" : "translate-x-0.5"
          }`}
          style={{ background: "var(--eval-white)" }}
        />
      </span>
    </button>
  );
}
