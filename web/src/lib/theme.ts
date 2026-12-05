import { useState } from 'react'

export type Theme = 'auto' | 'light' | 'dark'

const KEY = 'bxmonitor.theme'
const ORDER: Theme[] = ['auto', 'light', 'dark']

function stored(): Theme {
  try {
    const value = localStorage.getItem(KEY)
    return value === 'light' || value === 'dark' ? value : 'auto'
  } catch {
    return 'auto'
  }
}

/** "auto" leaves it to the system setting; the stylesheet reads data-theme for the other two. */
export function applyTheme(theme: Theme = stored()) {
  if (theme === 'auto') delete document.documentElement.dataset.theme
  else document.documentElement.dataset.theme = theme
}

export function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(stored)
  function next() {
    const chosen = ORDER[(ORDER.indexOf(theme) + 1) % ORDER.length]
    try {
      if (chosen === 'auto') localStorage.removeItem(KEY)
      else localStorage.setItem(KEY, chosen)
    } catch {
      // storage is blocked for this site: the choice lasts until the page is left
    }
    applyTheme(chosen)
    setTheme(chosen)
  }
  return [theme, next]
}
