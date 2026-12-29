'use client'

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'

export type D2Theme = 'dark' | 'light'

interface D2ThemeCtx {
  theme: D2Theme
  toggle: () => void
  isDark: boolean
}

const Ctx = createContext<D2ThemeCtx>({ theme: 'dark', toggle: () => {}, isDark: true })

export function D2ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<D2Theme>('dark')

  useEffect(() => {
    const saved = localStorage.getItem('d2-theme') as D2Theme | null
    const t: D2Theme = saved === 'light' ? 'light' : 'dark'
    setTheme(t)
    document.documentElement.setAttribute('data-d2', t)
  }, [])

  const toggle = () => {
    setTheme(prev => {
      const next: D2Theme = prev === 'dark' ? 'light' : 'dark'
      document.documentElement.setAttribute('data-d2', next)
      try { localStorage.setItem('d2-theme', next) } catch {}
      return next
    })
  }

  return <Ctx.Provider value={{ theme, toggle, isDark: theme === 'dark' }}>{children}</Ctx.Provider>
}

export const useD2Theme = () => useContext(Ctx)
