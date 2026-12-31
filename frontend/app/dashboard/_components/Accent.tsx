import type { ReactNode } from 'react'

export function Accent({ children }: { children: ReactNode }) {
  return (
    <span
      className="bg-clip-text text-transparent"
      style={{ backgroundImage: 'linear-gradient(180deg, var(--d2-primary-light) 0%, var(--d2-primary) 100%)' }}
    >
      {children}
    </span>
  )
}
