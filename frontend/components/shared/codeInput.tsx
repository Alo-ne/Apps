"use client"

import { ClipboardEvent, KeyboardEvent, useEffect, useRef, useState } from "react";

const LENGTH = 6;
const empty = () => Array<string>(LENGTH).fill("");

const TONES = {
  login: {
    box: "bg-white/[0.05] text-white focus:border-primary-light/70 focus:bg-white/[0.07] focus:ring-primary-light/20",
    filled: "border-primary-light/40",
    empty: "border-white/10 hover:border-white/20",
    hint: "text-white/40",
  },
  dash: {
    box: "bg-[var(--d2-input)] text-[var(--d2-text)] focus:border-[var(--d2-primary-light)] focus:ring-[var(--d2-primary-dim)]",
    filled: "border-[var(--d2-border-accent)]",
    empty: "border-[var(--d2-input-border)] hover:border-[var(--d2-border-accent)]",
    hint: "text-[var(--d2-text-muted)]",
  },
};

export const isCodeComplete = (code: string) => code.length === LENGTH;

// Six boxes, paste fills them all, backspace walks back
export function CodeInput({ value, onChange, disabled, tone = "dash" }: { value: string; onChange: (value: string) => void; disabled?: boolean; tone?: keyof typeof TONES }) {
  const [entered, setEntered] = useState(empty);
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  // The owner can clear it
  const digits = entered.join("") === value ? entered : empty();
  const colours = TONES[tone];

  // A disabled box loses its focus
  useEffect(() => {
    if (!disabled) refs.current.find((box) => box && !box.value)?.focus();
  }, [disabled]);

  const put = (index: number, digit: string) => digits.map((old, i) => (i === index ? digit : old));

  function fill(next: string[], focus: number) {
    setEntered(next);
    onChange(next.join(""));
    refs.current[Math.min(focus, LENGTH - 1)]?.focus();
  }

  function change(index: number, typed: string) {
    const numbers = typed.replace(/\D/g, "");
    if (typed && !numbers) return;
    // Autofill puts the whole code in one box
    if (numbers.length === LENGTH) return fill(numbers.split(""), LENGTH);
    fill(put(index, numbers.slice(-1)), numbers ? index + 1 : index);
  }

  function keyDown(e: KeyboardEvent, index: number) {
    if (e.key === "Backspace" && !digits[index] && index > 0) fill(put(index - 1, ""), index - 1);
  }

  function paste(e: ClipboardEvent) {
    e.preventDefault();
    const text = e.clipboardData.getData("text").replace(/\s/g, "");
    if (/^\d{6}$/.test(text)) fill(text.split(""), LENGTH);
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-2" onPaste={paste} role="group" aria-label="Six digit code">
        {digits.map((digit, i) => (
          <input
            key={i}
            ref={(el) => { refs.current[i] = el; }}
            type="text"
            inputMode="numeric"
            autoComplete={i === 0 ? "one-time-code" : "off"}
            aria-label={`Digit ${i + 1}`}
            value={digit}
            onChange={(e) => change(i, e.target.value)}
            onKeyDown={(e) => keyDown(e, i)}
            disabled={disabled}
            className={`w-full max-w-12 h-14 text-center font-heading text-xl font-medium rounded-xl border outline-none focus-visible:outline-none focus:ring-2 transition-[border-color,background-color,box-shadow] disabled:opacity-50 ${colours.box} ${digit ? colours.filled : colours.empty}`}
          />
        ))}
      </div>
      <p className={`mt-2 px-1 text-[13px] ${colours.hint}`}>Paste your 6-digit code or enter it manually</p>
    </div>
  );
}
