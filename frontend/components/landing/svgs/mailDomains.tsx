"use client"

import { motion, MotionValue, useTransform } from "framer-motion";
import { emailDomainList } from "@/constants/domains";

export const ALL_DOMAINS = emailDomainList;

const ROWS = 10;
const CELLS = 20;

const CLEARING = "linear-gradient(90deg, transparent 2%, #141322 13%, #141322 87%, transparent 98%)";

function Wall({ side, p }: { side: "left" | "right"; p: MotionValue<number> }) {
  const isLeft = side === "left";
  const x = useTransform(p, [0, 1], isLeft ? ["-4%", "-22%"] : ["-22%", "-4%"]);
  return (
    <div
      className={`absolute top-[-6%] h-[112%] w-[100vmax] ${isLeft ? "left-0" : "right-0"}`}
      style={{ transform: `rotateY(${isLeft ? 72 : -72}deg)`, transformOrigin: isLeft ? "0 50%" : "100% 50%" }}
    >
      <motion.div className="h-full w-max flex flex-col justify-between" style={{ x, willChange: "transform" }}>
        {Array.from({ length: ROWS }).map((_, r) => (
          <div key={r} className="flex font-heading font-medium text-[8svh] leading-none tracking-[-0.02em] text-white/[0.036]">
            {Array.from({ length: CELLS }).map((_, c) => (
              <span key={c} className="w-[34svh] shrink-0 whitespace-nowrap">{ALL_DOMAINS[(c + r) % ALL_DOMAINS.length]}</span>
            ))}
          </div>
        ))}
      </motion.div>
    </div>
  );
}

export default function MailDomainWalls({ p }: { p: MotionValue<number> }) {
  return (
    <div className="hidden md:block absolute inset-0 perspective-[900px] pointer-events-none" aria-hidden>
      <Wall side="left" p={p} />
      <Wall side="right" p={p} />
      <div className="absolute inset-0" style={{ background: CLEARING }} />
    </div>
  );
}
