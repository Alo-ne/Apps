"use client"

import { useEffect, useState } from "react";
import { animate, motion, useMotionValue, useTransform } from "framer-motion";
import { BsLockFill, BsUnlockFill } from "react-icons/bs";

export const VIEW_MS = 7000;

const GLYPHS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz0123456789+/";

export function stableScramble(text: string, length: number, turn = 0) {
  let seed = 7 + turn * 7919;
  for (const char of text) seed = (seed * 31 + char.charCodeAt(0)) >>> 0;
  let out = "";
  for (let i = 0; i < length; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    out += GLYPHS[(seed >>> 16) % GLYPHS.length];
  }
  return out;
}

const SEALED_TEXT = "font-mono text-[0.92em] text-[#a89bff]/70";
export const TURNING_LETTERS = 5;

type TurnProps = { before: string; after: string; sealed: boolean; delay: number };

function QuickTurn({ before, after, delay }: TurnProps) {
  const k = useMotionValue(0);
  useEffect(() => {
    const run = animate(k, 1, { duration: 0.52, delay, ease: "linear" });
    return () => run.stop();
  }, [k, delay]);
  const shown = useTransform(k, (v): string => {
    if (v <= 0) return before;
    if (v >= 1) return after;
    const width = Math.round(before.length + (after.length - before.length) * v);
    const front = Math.floor(v * width);
    return after.slice(0, front) + stableScramble(before, Math.max(0, width - front), Math.floor(v * 12));
  });
  return <motion.span>{shown}</motion.span>;
}

function SlowTurn({ before, after, sealed, delay }: TurnProps) {
  const k = useMotionValue(0);
  useEffect(() => {
    const run = animate(k, 1, { duration: 1.6, delay: delay * 2, ease: [0.45, 0, 0.35, 1] });
    return () => run.stop();
  }, [k, delay]);
  const cipher = sealed ? after : before;
  const turning = useTransform(k, (v): string => {
    if (v <= 0 || v >= 1) return cipher;
    const from = Math.max(0, Math.round(v * cipher.length) - (sealed ? TURNING_LETTERS : 0));
    const size = Math.min(TURNING_LETTERS, cipher.length - from);
    return cipher.slice(0, from) + stableScramble(cipher, size, Math.floor(v * 16)) + cipher.slice(from + size);
  });
  const covered = useTransform(k, (v) => `inset(-20% ${((1 - v) * 100).toFixed(2)}% -20% 0)`);
  const left = useTransform(k, (v) => `inset(-20% 0 -20% ${(v * 100).toFixed(2)}%)`);
  return (
    <span className="inline-grid items-baseline align-bottom">
      <motion.span className={`[grid-area:1/1] ${SEALED_TEXT}`} style={{ clipPath: sealed ? covered : left }}>{turning}</motion.span>
      <motion.span className="[grid-area:1/1]" style={{ clipPath: sealed ? left : covered }}>{sealed ? before : after}</motion.span>
    </span>
  );
}

export function Sealed({ text, code = text, sealed, slow, delay = 0, length, reduced }: { text: string; code?: string; sealed: boolean; slow: boolean; delay?: number; length?: number; reduced: boolean }) {
  const target = sealed ? stableScramble(code, length ?? Math.ceil(code.length * 1.35)) : text;
  const [run, setRun] = useState({ id: 0, before: target, after: target, sealed, slow: false });
  if (run.after !== target) setRun({ id: run.id + 1, before: run.after, after: target, sealed, slow: slow && run.sealed !== sealed });

  const Turn = run.slow ? SlowTurn : QuickTurn;
  return (
    <span className={`transition-colors duration-500 ${sealed && (reduced || !run.slow) ? SEALED_TEXT : ""}`}>
      {reduced || !run.id ? target : <Turn key={run.id} before={run.before} after={run.after} sealed={run.sealed} delay={delay} />}
    </span>
  );
}

export function Lock({ sealed, slow }: { sealed: boolean; slow: boolean }) {
  const fade = `[grid-area:1/1] ${slow ? "transition-opacity duration-700 delay-500" : ""}`;
  return (
    <span className="grid">
      <BsLockFill className={`${fade} ${sealed ? "" : "opacity-0"}`} />
      <BsUnlockFill className={`${fade} ${sealed ? "opacity-0" : ""}`} />
    </span>
  );
}

const VIEWS = [
  { sealed: false, label: "What you see" },
  { sealed: true, label: "What we see" },
];

export function ViewSwitch({ sealed, slow, onPick }: { sealed: boolean; slow: boolean; onPick: (sealed: boolean) => void }) {
  return (
    <div className="flex p-1 rounded-lg bg-white/5 border border-white/10 text-[max(15px,1.6svh)]" role="group" aria-label="Whose view to show">
      {VIEWS.map((view) => (
        <button
          key={view.label}
          type="button"
          aria-pressed={view.sealed === sealed}
          onClick={() => onPick(view.sealed)}
          className={`flex-1 px-4 h-[max(36px,4svh)] whitespace-nowrap rounded-md cursor-pointer transition-colors ${slow ? "duration-1000 hover:duration-150" : ""} ${view.sealed === sealed ? "bg-primary text-white" : "text-white/65 hover:text-white"}`}
        >
          {view.label}
        </button>
      ))}
    </div>
  );
}
