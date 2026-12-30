"use client"

import { ReactNode } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import DrawnWings from "@/components/landing/svgs/drawnWings";

// The original login layout, heading over a glass card on drifting violet light, without the grid
export function ClassicShell({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion();
  const drift = (x: string[], y: string[], duration: number) =>
    reduced ? {} : { animate: { left: x, top: y }, transition: { duration, repeat: Infinity, ease: "easeInOut" as const } };
  return (
    <main data-landing className="relative min-h-svh w-full flex items-center justify-center overflow-hidden font-sans bg-background px-4 py-16">
      <div aria-hidden className="absolute inset-0 pointer-events-none">
        <motion.div className="absolute size-[42rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-radial from-[#7c6bff]/25 to-transparent to-65%" style={{ left: "30%", top: "30%" }} {...drift(["30%", "68%", "30%"], ["30%", "66%", "30%"], 22)} />
        <motion.div className="absolute size-[36rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-radial from-[#a89bff]/15 to-transparent to-65%" style={{ left: "70%", top: "70%" }} {...drift(["70%", "32%", "70%"], ["70%", "34%", "70%"], 26)} />
      </div>
      <div aria-hidden className="absolute inset-0 pointer-events-none bg-[url('/images/Grain.png')] bg-[length:200px] opacity-[0.06]" />
      <Link href="/" aria-label="Back to Alo.ne home" className="absolute top-[var(--nav-logo-top)] left-[var(--nav-px)] z-10">
        <DrawnWings className="h-[var(--nav-logo)] w-auto text-[#e2e2ef]" />
      </Link>
      <div className="relative z-10 w-full max-w-[440px] space-y-6 [zoom:var(--auth-zoom)]">{children}</div>
    </main>
  );
}

export function ClassicHeading({ lead, accent, children }: { lead: string; accent: string; children: ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, y: -14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }} className="space-y-3 text-center">
      <h1 className="font-heading font-medium text-[2.4rem] leading-[1.05] tracking-[-0.03em] text-white/95">
        {lead} <span className="bg-gradient-to-r from-primary-light to-primary bg-clip-text text-transparent">{accent}</span>
      </h1>
      <p className="text-[15px] text-white/55">{children}</p>
    </motion.div>
  );
}

export function ClassicCard({ children }: { children: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
      className="rounded-2xl border border-white/10 bg-[#1b1a2c]/75 backdrop-blur-xl shadow-[0_30px_80px_-30px_#000,inset_0_1px_0_#ffffff0d] p-7 sm:p-8"
    >
      {children}
    </motion.div>
  );
}

export function ClassicLabel({ htmlFor, icon, children }: { htmlFor: string; icon: ReactNode; children: ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="flex items-center gap-2 px-1 mb-2 text-sm text-white/70">
      <span className="text-primary-light/80 [&_svg]:size-3.5" aria-hidden>{icon}</span>
      {children}
    </label>
  );
}

// The input fills its whole box so browser autofill paints the full field, not a patch inside it
export const classicInput =
  "w-full h-12 px-4 rounded-xl bg-white/[0.05] border border-white/10 hover:border-white/20 text-[15px] text-white placeholder:text-white/30 outline-none focus-visible:outline-none focus:border-primary-light/70 focus:bg-white/[0.07] focus:ring-2 focus:ring-primary-light/20 transition-[border-color,background-color,box-shadow] duration-200 disabled:opacity-60 [&:-webkit-autofill]:[-webkit-box-shadow:0_0_0_1000px_#25243a_inset!important]";

export function ClassicButton({ loading, disabled, loadingText, children }: { loading?: boolean; disabled?: boolean; loadingText: string; children: ReactNode }) {
  return (
    <button
      type="submit"
      disabled={loading || disabled}
      className="w-full h-12 rounded-xl bg-gradient-to-r from-primary to-primary-light text-white text-[15px] font-medium shadow-[0_10px_30px_-10px_#7c6bff] enabled:hover:shadow-[0_14px_36px_-10px_#7c6bff] enabled:hover:brightness-110 enabled:active:scale-[0.99] disabled:opacity-50 transition-[filter,box-shadow,transform] cursor-pointer disabled:cursor-not-allowed"
    >
      <span className="flex items-center justify-center gap-2">
        {loading && <span className="size-4 rounded-full border-2 border-white/30 border-t-white animate-spin" aria-hidden />}
        {loading ? loadingText : children}
      </span>
    </button>
  );
}

export function ClassicError({ children }: { children: ReactNode }) {
  return (
    <motion.p role="alert" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} className="px-3.5 py-3 rounded-xl bg-[#ff8fa3]/10 border border-[#ff8fa3]/25 text-sm text-[#ffb3c0]">
      {children}
    </motion.p>
  );
}

export function ClassicFooter({ children }: { children: ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }} className="space-y-3 text-center">
      {children}
    </motion.div>
  );
}
