import { useSyncExternalStore } from 'react'

/** True while the CSS media query matches (re-renders when it changes). */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(query)
      mq.addEventListener('change', onChange)
      return () => mq.removeEventListener('change', onChange)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )
}

/** Phone-sized screens: matches the 640px breakpoint in index.css. */
export const PHONE_QUERY = '(max-width: 640px)'
export const useIsPhone = () => useMediaQuery(PHONE_QUERY)
