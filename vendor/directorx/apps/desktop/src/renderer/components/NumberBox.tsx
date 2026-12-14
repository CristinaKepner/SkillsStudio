import { useRef, useState } from "react";
import { trimNumber } from "../format";

/**
 * A number typed in: any valid value, not only a slider's steps. Enter or leaving the box commits it, clamped to
 * the parameter's limits (a whole number where the parameter takes one); Escape puts the old value back.
 */
export function NumberBox({
  value,
  unit,
  int,
  min,
  max,
  label,
  className,
  onCommit,
}: {
  value: number;
  unit?: string;
  int?: boolean;
  min?: number;
  max?: number;
  label?: string;
  className?: string;
  onCommit: (v: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const cancel = useRef(false);
  const shown = draft ?? (int ? String(Math.round(value)) : trimNumber(value, 3));
  const commit = () => {
    const typed = draft;
    setDraft(null);
    if (cancel.current || typed === null || !typed.trim()) {
      cancel.current = false;
      return;
    }
    const x = Number(typed.replace(/[，,]/g, ".").replace(/[^\d.+-]/g, ""));
    if (!Number.isFinite(x)) return;
    let v = int ? Math.round(x) : Math.round(x * 1000) / 1000;
    if (min !== undefined) v = Math.max(min, v);
    if (max !== undefined) v = Math.min(max, v);
    if (v !== value) onCommit(v);
  };
  return (
    <label className={`num nodrag ${className ?? ""}`}>
      <input
        value={shown}
        inputMode="decimal"
        aria-label={label}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={commit}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") {
            cancel.current = true;
            (e.target as HTMLInputElement).blur();
          }
        }}
      />
      {unit && <span className="u">{unit}</span>}
    </label>
  );
}
