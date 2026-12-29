"use client"

import { useEffect } from "react";
import { animate, motion, MotionValue, useMotionValue, useReducedMotion, useTransform } from "framer-motion";
import { BsLockFill, BsUnlockFill } from "react-icons/bs";
import { stableScramble, TURNING_LETTERS } from "../sealed";
import { LOGO_PATH, LOGO_VIEWBOX } from "./logoPath";

const VIEWBOX = "0 0 640 420";
const BACK = "0,60 640,60 640,392 612,420 28,420 0,392";
const LINER = "0,62 320,270 640,62 640,392 612,420 28,420 0,392";
const LEFT = "0,76 310,286 182,420 28,420 0,392";
const RIGHT = "640,76 330,286 458,420 612,420 640,392";
const BOTTOM = "320,298 446,420 194,420";
const FLAP = "0,60 640,60 640,80 346,292 320,308 294,292 0,80";
const SEAL_LEFT = "320,238 320,258 306,272 320,286 320,306 286,272";
const SEAL_RIGHT = "320,238 320,258 334,272 320,286 320,306 354,272";

function Shard({ points, z, face, depth = 6 }: { points: string; z: number; face: string; depth?: number }) {
  return (
    <>
      {Array.from({ length: depth }).map((_, i) => (
        <svg key={i} viewBox={VIEWBOX} className="absolute inset-0 w-full h-full overflow-visible" style={{ transform: `translateZ(${z - (i + 1) * 1.6}px)` }}>
          <polygon points={points} fill="url(#mailEdge)" />
        </svg>
      ))}
      <svg viewBox={VIEWBOX} className="absolute inset-0 w-full h-full overflow-visible" style={{ transform: `translateZ(${z}px)` }}>
        <polygon points={points} fill="#141322" />
        <polygon points={points} fill={face} stroke="#a89bff" strokeOpacity={0.55} strokeWidth={0.8} />
      </svg>
    </>
  );
}

const MESSAGES = [
  { from: "alo.ne", subject: "Your new address is ready", time: "now", size: "2KB" },
  { from: "vibes@alo.ne", subject: "Weekend playlist", time: "21:04", size: "6.1MB", attachment: "playlist.zip" },
  { from: "ceo@deni.al", subject: "Re: It wasn't me", time: "18:32", size: "3KB", cc: "CC lazycat@e.rip" },
  { from: "richboi@exitsc.am", subject: "Where did the money go", time: "Mon", size: "4KB" },
];

const LETTER_WIDTH = 560;
const LETTER_VIEWBOX = "0 0 560 330";
const INK = "#141322";
const LINK = "#4a38d6";
const FIGTREE = { fontFamily: "var(--font-figtree)" };
const MONO_ADVANCE = 0.6;

const rowY = (i: number) => 72 + i * 57;

function LetterPaper({ address, settle }: { address: MotionValue<string>; settle: MotionValue<number> }) {
  return (
    <svg viewBox={LETTER_VIEWBOX} className="absolute inset-0 w-full h-full overflow-visible" style={FIGTREE}>
      <polygon points="22,0 560,0 560,308 538,330 0,330 0,22" fill="url(#mailLetter)" />
      <svg x={26} y={18} width={66} height={18.2} viewBox={LOGO_VIEWBOX}><path d={LOGO_PATH} fill="#7c6bff" /></svg>
      <text x={104} y={33} fontSize={18} fontWeight={600} fill={INK}>Inbox</text>
      <motion.text x={160} y={33} fontSize={16} fontWeight={600} fill={LINK}>{address}</motion.text>
      <text x={508} y={33} fontSize={15} textAnchor="end" fill={INK} fillOpacity={0.55}>4 new</text>
      <line x1={26} x2={534} y1={48} y2={48} stroke={INK} strokeOpacity={0.14} />
      <motion.rect x={14} y={50} width={532} height={52} rx={6} fill="#7c6bff" style={{ opacity: settle }} />
      {MESSAGES.map((m, i) => {
        const y = rowY(i);
        return (
          <g key={m.from}>
            <polygon points={`${26},${y - 6} ${33},${y - 13} ${40},${y - 6} ${33},${y + 1}`} fill={i === 0 ? "#7c6bff" : "none"} stroke="#7c6bff" strokeWidth={1.4} />
            <text x={534} y={y} fontSize={15} textAnchor="end" fill={INK} fillOpacity={0.55}>{m.time}</text>
            <text x={534} y={y + 23} fontSize={15} textAnchor="end" fill={INK} fillOpacity={0.55}>{m.size}</text>
            {i < MESSAGES.length - 1 && <line x1={52} x2={534} y1={y + 36} y2={y + 36} stroke={INK} strokeOpacity={0.09} />}
          </g>
        );
      })}
    </svg>
  );
}

function OpenMail() {
  return (
    <svg viewBox={LETTER_VIEWBOX} className="absolute inset-0 w-full h-full overflow-visible" style={FIGTREE}>
      <BsUnlockFill x={518} y={19} size={16} color={LINK} />
      {MESSAGES.map((m, i) => {
        const y = rowY(i);
        return (
          <g key={m.from}>
            <text x={52} y={y} fontSize={17} fontWeight={600} fill={INK}>{m.from}</text>
            <text x={52} y={y + 23} fontSize={16} fill={INK} fillOpacity={0.72}>{m.subject}</text>
            {m.attachment && (
              <g>
                <rect x={330} y={y + 7} width={132} height={25} rx={4} fill="#7c6bff" fillOpacity={0.14} />
                <path d={`M${342} ${y + 25}v-9l5-4h6v13z`} fill="none" stroke="#7c6bff" strokeWidth={1.4} />
                <text x={362} y={y + 24} fontSize={14} fontWeight={600} fill={LINK}>{m.attachment}</text>
              </g>
            )}
            {m.cc && <text x={462} y={y + 23} fontSize={14} textAnchor="end" fill={INK} fillOpacity={0.55}>{m.cc}</text>}
          </g>
        );
      })}
      <text x={280} y={304} fontSize={14} textAnchor="middle" fill={INK} fillOpacity={0.55}>Opened in your browser</text>
    </svg>
  );
}

function CipherLine({ text, x, y, size, front }: { text: string; x: number; y: number; size: number; front: MotionValue<number> }) {
  const cipher = stableScramble(text, Math.ceil(text.length * 1.35));
  const shown = useTransform(front, (v) => {
    const reached = Math.floor((v * LETTER_WIDTH - x) / (size * MONO_ADVANCE));
    const from = Math.max(0, reached - TURNING_LETTERS);
    if (reached < 0 || from >= cipher.length) return cipher;
    const turning = Math.min(TURNING_LETTERS, cipher.length - from);
    return cipher.slice(0, from) + stableScramble(cipher, turning, Math.floor(v * 32)) + cipher.slice(from + turning);
  });
  return <motion.text x={x} y={y} fontSize={size} fill={LINK}>{shown}</motion.text>;
}

function SealedMail({ front }: { front: MotionValue<number> }) {
  return (
    <svg viewBox={LETTER_VIEWBOX} className="absolute inset-0 w-full h-full overflow-visible font-mono">
      <BsLockFill x={518} y={19} size={16} color={LINK} />
      {MESSAGES.map((m, i) => (
        <g key={m.from}>
          <CipherLine text={m.from} x={52} y={rowY(i)} size={15.5} front={front} />
          <g opacity={0.72}><CipherLine text={`${m.subject}${m.attachment ?? m.cc ?? ""}`} x={52} y={rowY(i) + 23} size={14.5} front={front} /></g>
        </g>
      ))}
      <text x={280} y={304} fontSize={14} textAnchor="middle" fill={LINK}>ML-KEM-768 + X25519</text>
    </svg>
  );
}

function Letter({ address, settle, sealed, slow }: { address: MotionValue<string>; settle: MotionValue<number>; sealed: boolean; slow: boolean }) {
  const reduced = useReducedMotion();
  const front = useMotionValue(sealed ? 1 : 0);
  useEffect(() => {
    const run = animate(front, sealed ? 1 : 0, reduced ? { duration: 0 } : { duration: slow ? 2.4 : 0.55, ease: slow ? [0.45, 0, 0.35, 1] : "easeInOut" });
    return () => run.stop();
  }, [front, sealed, slow, reduced]);

  const openClip = useTransform(front, (v) => `inset(-5% -5% -5% ${(v * 100).toFixed(2)}%)`);
  const sealedClip = useTransform(front, (v) => `inset(-5% ${((1 - v) * 100).toFixed(2)}% -5% -5%)`);
  const lineX = useTransform(front, (v) => `${(v * 100).toFixed(2)}%`);
  const lineOpacity = useTransform(front, [0, 0.05, 0.95, 1], [0, 1, 1, 0]);

  return (
    <>
      <LetterPaper address={address} settle={settle} />
      <motion.div className="absolute inset-0" style={{ clipPath: openClip }}><OpenMail /></motion.div>
      <motion.div className="absolute inset-0" style={{ clipPath: sealedClip }}><SealedMail front={front} /></motion.div>
      <motion.div className="absolute inset-0" style={{ x: lineX, opacity: lineOpacity }}>
        <div className="absolute inset-y-0 left-0 w-0.5 -translate-x-1/2 bg-primary shadow-[0_0_1.2em_0.3em_#7c6bff66]" />
      </motion.div>
    </>
  );
}

export function EnvelopeBack() {
  return (
    <>
      <svg width="0" height="0" className="absolute">
        <defs>
          <linearGradient id="mailEdge" x1="0" y1="0" x2="1" y2="0.4">
            <stop offset="0" stopColor="#7c6bff" stopOpacity={0.45} />
            <stop offset="0.45" stopColor="#a89bff" />
            <stop offset="1" stopColor="#7c6bff" stopOpacity={0.6} />
          </linearGradient>
          <linearGradient id="mailFaceLeft" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#a89bff" stopOpacity={0.34} />
            <stop offset="1" stopColor="#7c6bff" stopOpacity={0.12} />
          </linearGradient>
          <linearGradient id="mailFaceRight" x1="1" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#7c6bff" stopOpacity={0.42} />
            <stop offset="1" stopColor="#7c6bff" stopOpacity={0.1} />
          </linearGradient>
          <linearGradient id="mailFaceBottom" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#a89bff" stopOpacity={0.3} />
            <stop offset="1" stopColor="#7c6bff" stopOpacity={0.14} />
          </linearGradient>
          <linearGradient id="mailFlap" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#7c6bff" stopOpacity={0.3} />
            <stop offset="1" stopColor="#a89bff" stopOpacity={0.5} />
          </linearGradient>
          <linearGradient id="mailLetter" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="1" stopColor="#e2e2ef" />
          </linearGradient>
        </defs>
      </svg>

      <Shard points={BACK} z={-34} face="#7c6bff14" depth={8} />
    </>
  );
}

export function EnvelopeFront() {
  return (
    <>
      <svg viewBox={VIEWBOX} className="absolute inset-0 w-full h-full overflow-visible" style={{ transform: "translateZ(-4px)" }}>
        <polygon points={LINER} fill="#141322" />
      </svg>

      <Shard points={LEFT} z={8} face="url(#mailFaceLeft)" />
      <Shard points={RIGHT} z={8} face="url(#mailFaceRight)" />
      <Shard points={BOTTOM} z={12} face="url(#mailFaceBottom)" />
    </>
  );
}

export function EnvelopeFlap({ p }: { p: MotionValue<number> }) {
  const flapRotate = useTransform(p, [0.08, 0.32], [0, 180]);
  const flapZ = useTransform(p, [0.08, 0.32], [20, -24]);
  const sealLeftX = useTransform(p, [0.01, 0.13], [0, -46]);
  const sealRightX = useTransform(p, [0.01, 0.13], [0, 46]);
  const sealOpacity = useTransform(p, [0.05, 0.13], [1, 0]);

  return (
    <motion.div className="absolute inset-0 transform-3d" style={{ rotateX: flapRotate, z: flapZ, transformOrigin: "50% 14.29%" }}>
      {/* Firefox misplaces this without its own transform */}
      <svg viewBox={VIEWBOX} className="absolute inset-0 w-full h-full overflow-visible" style={{ transform: "translateZ(0)" }}>
        <polygon points={FLAP} fill="#141322" />
        <polygon points={FLAP} fill="url(#mailFlap)" stroke="#a89bff" strokeOpacity={0.7} strokeWidth={0.8} />
        <motion.polygon points={SEAL_LEFT} fill="#e2e2ef" style={{ x: sealLeftX, opacity: sealOpacity }} />
        <motion.polygon points={SEAL_RIGHT} fill="#a89bff" style={{ x: sealRightX, opacity: sealOpacity }} />
      </svg>
    </motion.div>
  );
}

export default function MailEnvelope({ p, address, settle, sealed, slow }: { p: MotionValue<number>; address: MotionValue<string>; settle: MotionValue<number>; sealed: boolean; slow: boolean }) {
  const letterY = useTransform(p, [0.24, 0.62], ["0%", "-72%"]);

  return (
    <div className="relative w-full aspect-[640/420] transform-3d" aria-hidden>
      <EnvelopeBack />
      <motion.div className="absolute left-[6.25%] w-[87.5%] top-[16.67%] aspect-[560/330]" style={{ y: letterY, z: -10 }}>
        <Letter address={address} settle={settle} sealed={sealed} slow={slow} />
      </motion.div>
      <EnvelopeFront />
      <EnvelopeFlap p={p} />
    </div>
  );
}
