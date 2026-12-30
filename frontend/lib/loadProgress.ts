import { useEffect } from 'react'
import { create } from 'zustand'

const newLoad = (steps = 0) => ({ done: 0, total: 0, held: 0, steps })
let load = newLoad()

export const usePageShown = create(() => false)

export function startLoad(steps: number) {
  load = newLoad(steps)
  usePageShown.setState(false)
}

export const loadedPart = () => load.done / Math.max(load.total, load.steps, 1)

export const isLoaded = () => load.done === load.total

export const isHeld = () => load.held > 0

export function useHoldLoading() {
  useEffect(() => {
    const current = load
    current.total++
    current.held++
    return () => {
      current.done++
      current.held--
    }
  }, [])
}

export function track<T>(request: Promise<T>): Promise<T> {
  const current = load
  current.total++
  return request.finally(() => { current.done++ })
}
