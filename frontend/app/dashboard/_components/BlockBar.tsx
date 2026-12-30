import type { CSSProperties } from 'react'

export default function BlockBar({ done, label = 'Loading', className = 'w-40 h-2.5', colour = 'text-white [[data-d2=light]_&]:text-black' }: {
  done?: number
  label?: string
  className?: string
  colour?: string
}) {
  const isUnknown = done === undefined
  const filled = isUnknown ? 0 : Math.floor(done * 10)

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={isUnknown ? undefined : Math.round(done * 100)}
      className={`flex gap-[3px] ${isUnknown ? 'blocks-filling' : ''} ${colour} ${className}`}
    >
      {Array.from({ length: 10 }, (_, i) => (
        <span
          key={i}
          style={{ '--block': i } as CSSProperties}
          className={`flex-1 rounded-[2px] ${isUnknown ? '' : `bg-current transition-opacity duration-400 ${i === filled ? 'block-now' : i > filled ? 'opacity-[0.16]' : ''}`}`}
        />
      ))}
    </div>
  )
}
