import { useSyncExternalStore } from 'react'

// Chrome/Edge/Samsung fire `beforeinstallprompt` once, early, on whatever page the visitor lands
// on. It's captured here at module load (imported from main.tsx) so the /install page can still
// trigger the native install dialog even if the visitor arrived on another page first.
// No preventDefault(): the browser's own install hints stay visible too.
type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferred: InstallPromptEvent | null = null
let justInstalled = false
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    deferred = e as InstallPromptEvent
    notify()
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    justInstalled = true
    notify()
  })
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function useInstallPrompt() {
  const canPrompt = useSyncExternalStore(subscribe, () => deferred !== null)
  const installed = useSyncExternalStore(subscribe, () => justInstalled)
  const prompt = async () => {
    if (!deferred) return false
    const e = deferred
    deferred = null // a prompt event can only be used once
    notify()
    await e.prompt()
    const { outcome } = await e.userChoice
    return outcome === 'accepted'
  }
  return { canPrompt, installed, prompt }
}

// True once Android has finished installing this PWA (Chrome on Android only; needs the
// manifest's related_applications self-entry). null = browser can't tell us.
export async function isAppInstalled(): Promise<boolean | null> {
  const nav = navigator as Navigator & { getInstalledRelatedApps?: () => Promise<unknown[]> }
  if (!nav.getInstalledRelatedApps) return null
  try {
    return (await nav.getInstalledRelatedApps()).length > 0
  } catch {
    return null
  }
}

export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true

export type Platform =
  | 'ios-safari' // Share → Add to Home Screen
  | 'ios-other' // Chrome/Edge/Firefox on iOS 16.4+: same Share sheet, button in the address bar
  | 'ios-inapp' // Facebook/Instagram/Messenger/etc. webviews: must open in Safari first
  | 'android-inapp' // can be bounced into Chrome with an intent:// link
  | 'android'
  | 'desktop'

export function detectPlatform(): Platform {
  const ua = navigator.userAgent
  const iOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const inApp = /FBAN|FBAV|FB_IAB|Instagram|Messenger|Line\/|MicroMessenger|Snapchat|TikTok|musical_ly|LinkedInApp|Twitter|wv\)/.test(ua)
  if (iOS) {
    if (inApp) return 'ios-inapp'
    if (/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua)) return 'ios-other'
    if (!/Safari/.test(ua)) return 'ios-inapp' // bare WKWebView (no "Safari" token)
    return 'ios-safari'
  }
  if (/Android/.test(ua)) return inApp ? 'android-inapp' : 'android'
  return 'desktop'
}

// Opens the current URL in Chrome from an Android in-app browser; falls back to the same URL.
export function chromeIntentUrl(href: string) {
  const u = new URL(href)
  return `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(href)};end`
}
