import { CSSProperties, useId } from "react";
import { LogoPart } from "./logoPath";

const TAILS = [0.3, 0.2, 0.1];

export function LogoPieces({ parts, lights = false }: { parts: LogoPart[]; lights?: boolean }) {
  const id = useId();
  return (
    <>
      <clipPath id={id}>{parts.map(({ d }) => <path key={d} d={d} clipRule="evenodd" />)}</clipPath>
      {parts.map(({ start, lag, from, d }) => (
        <g key={d} style={{ "--start": `${start}s`, "--lag": `${lag * 3.33}s`, "--from": from } as CSSProperties}>
          <path d={d} fillRule="evenodd" className="logo-fill" />
          <path d={d} pathLength={1} className="logo-line" />
          <path d={d} pathLength={1} className="logo-spark" />
          {lights && TAILS.map((tail) => (
            <path key={tail} d={d} pathLength={1} className="logo-light" strokeDasharray={`${tail} ${1 - tail}`} style={{ "--tail": `${tail}px` } as CSSProperties} />
          ))}
        </g>
      ))}
      <g clipPath={`url(#${id})`}><rect width="18%" height="300%" y="-50%" className="logo-shine" /></g>
    </>
  );
}

export default function DrawnLogo({ viewBox, parts, className = "" }: { viewBox: string; parts: LogoPart[]; className?: string }) {
  const id = useId();
  const [x, , width] = viewBox.split(" ").map(Number);
  return (
    <svg viewBox={viewBox} className={`drawn-logo ${className}`} style={{ "--wire": `url(#${id})` } as CSSProperties} aria-hidden>
      <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={x} x2={x + width}>
        <stop stopColor="#555dff" />
        <stop offset="50%" stopColor="#7c6bff" />
        <stop offset="100%" stopColor="#a89bff" />
      </linearGradient>
      <LogoPieces parts={parts} lights />
    </svg>
  );
}
