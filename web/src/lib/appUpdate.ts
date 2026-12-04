import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'

// The service worker (vite-plugin-pwa autoUpdate) installs new releases in the background and
// takes control, but the already-open page keeps running the old JS until a reload. So: note
// when a new worker takes over, and reload on the next in-app navigation (e.g. right after
// login) — never mid-form. Also check for releases when the app returns to the foreground and
// hourly, since an installed app can stay open for days.
let updateReady = false

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller // false on first-ever install
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) updateReady = true
  })
  const check = () => navigator.serviceWorker.getRegistration().then((r) => r?.update()).catch(() => {})
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') check()
  })
  setInterval(check, 60 * 60 * 1000)
}

export function useReloadOnUpdate() {
  const { pathname } = useLocation()
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    if (updateReady) window.location.reload()
  }, [pathname])
}
