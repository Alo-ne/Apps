import { CSSProperties, useId } from "react";
import { LogoPieces } from "./drawnLogo";
import { LOGO_PARTS, LOGO_PATH, LOGO_VIEWBOX } from "./logoPath";

const AREA = { x: -16, y: 161, width: 544, height: 173 };

export default function DrawnWings({ className = "" }: { className?: string }) {
  const id = useId();
  return (
    <svg viewBox={LOGO_VIEWBOX} className={`drawn-wings ${className}`} aria-hidden>
      <linearGradient id={`${id}across`} gradientUnits="userSpaceOnUse" x1="0" x2="512">
        <stop stopColor="#555dff" />
        <stop offset="33.3%" stopColor="#7c6bff" />
        <stop offset="66.7%" stopColor="#93489f" />
        <stop offset="100%" stopColor="#b42d5c" />
      </linearGradient>
      <linearGradient id={`${id}down`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="177" y2="319">
        <stop stopColor="#a89bff" stopOpacity="0.25" />
        <stop offset="50%" stopColor="#a89bff" stopOpacity="0" />
        <stop offset="50%" stopColor="#4a38d6" stopOpacity="0" />
        <stop offset="100%" stopColor="#4a38d6" stopOpacity="0.39" />
      </linearGradient>
      <pattern id={`${id}colours`} patternUnits="userSpaceOnUse" viewBox="-16 161 544 173" {...AREA}>
        <rect {...AREA} fill={`url(#${id}across)`} />
        <rect {...AREA} fill={`url(#${id}down)`} />
      </pattern>
      <filter id={`${id}glow`} filterUnits="userSpaceOnUse" x="-80" y="97" width="672" height="301" colorInterpolationFilters="sRGB">
        <feGaussianBlur stdDeviation="16" />
        <feMerge><feMergeNode /><feMergeNode in="SourceGraphic" /></feMerge>
      </filter>
      <g className="wings-colours" filter={`url(#${id}glow)`} style={{ "--paint": `url(#${id}colours)` } as CSSProperties}>
        <LogoPieces parts={LOGO_PARTS} />
      </g>
      <path d={LOGO_PATH} fill="currentColor" className="wings-plain" />
    </svg>
  );
}
