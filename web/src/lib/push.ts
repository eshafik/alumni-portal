import { api } from '../api/client'
import { refreshUnread } from './feed'

// Browser push via FCM. The Firebase SDK is imported lazily, only when a member turns push on (or
// already has it on), so normal page loads don't pay for it.

interface PushConfig {
  enabled: boolean
  apiKey?: string
  projectId?: string
  messagingSenderId?: string
  appId?: string
  vapidKey?: string
}

const TOKEN_KEY = 'pushToken'
// Push is ON by default; only an explicit switch-off on this device opts out.
const OPT_OUT_KEY = 'pushOptOut'
const PROMPT_SNOOZE_KEY = 'pushPromptSnoozedUntil'
const SYNCED_KEY = 'pushSyncedAt'
let configPromise: Promise<PushConfig> | null = null
const getConfig = () => (configPromise ??= api.get<PushConfig>('/api/push/config').catch(() => ({ enabled: false })))

export type PushStatus = 'unsupported' | 'needs-install' | 'disabled-by-server' | 'denied' | 'on' | 'off'

const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

export async function pushStatus(): Promise<PushStatus> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    // iOS only exposes web push to the installed (home-screen) app.
    return isIOS() && !isStandalone() ? 'needs-install' : 'unsupported'
  }
  if (!(await getConfig()).enabled) return 'disabled-by-server'
  if (Notification.permission === 'denied') return 'denied'
  return Notification.permission === 'granted' && !localStorage.getItem(OPT_OUT_KEY) ? 'on' : 'off'
}

// The soft "turn on notifications" prompt: shown while push is still off by default (never asked,
// not opted out), unless snoozed with "Not now".
export async function shouldPromptPush(): Promise<boolean> {
  if (localStorage.getItem(OPT_OUT_KEY)) return false
  if (Number(localStorage.getItem(PROMPT_SNOOZE_KEY) || 0) > Date.now()) return false
  return (await pushStatus()) === 'off' && Notification.permission === 'default'
}

export function snoozePushPrompt(days = 7) {
  localStorage.setItem(PROMPT_SNOOZE_KEY, String(Date.now() + days * 86400000))
}

async function fcmToken(cfg: PushConfig): Promise<string> {
  const [{ initializeApp, getApps }, { getMessaging, getToken }] = await Promise.all([import('firebase/app'), import('firebase/messaging')])
  const app =
    getApps()[0] ??
    initializeApp({ apiKey: cfg.apiKey, projectId: cfg.projectId, messagingSenderId: cfg.messagingSenderId, appId: cfg.appId })
  // Our own PWA service worker receives the pushes (see public/push-sw.js).
  const registration = await navigator.serviceWorker.ready
  return getToken(getMessaging(app), { vapidKey: cfg.vapidKey, serviceWorkerRegistration: registration })
}

// Must be called from a user gesture (button tap): browsers require it for the permission prompt.
export async function enablePush(): Promise<PushStatus> {
  const cfg = await getConfig()
  if (!cfg.enabled) return 'disabled-by-server'
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off'
  localStorage.removeItem(OPT_OUT_KEY)
  const token = await fcmToken(cfg)
  await api.post('/api/push/subscribe', { token })
  localStorage.setItem(TOKEN_KEY, token)
  localStorage.setItem(SYNCED_KEY, String(Date.now()))
  return 'on'
}

// optOut=true: the member switched push off on this device (remembered).
// optOut=false: logout — stop this account's pushes, but the next login gets push by default again.
export async function disablePush(optOut = true): Promise<void> {
  if (optOut) localStorage.setItem(OPT_OUT_KEY, '1')
  const token = localStorage.getItem(TOKEN_KEY)
  localStorage.removeItem(TOKEN_KEY)
  if (token) await api.post('/api/push/unsubscribe', { token }).catch(() => {})
}

// On app start: if this device has push on, re-register the (possibly rotated) token, and let
// the service worker poke the bell when a push arrives while the app is open.
let initDone = false
export async function initPush() {
  if (initDone || !('serviceWorker' in navigator)) return
  initDone = true
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.type === 'feed-refresh') refreshUnread(true)
  })
  // Default on: if the browser already allows notifications and the member hasn't opted out,
  // (re)register this device for the logged-in account — no prompt, no tap needed.
  const saved = localStorage.getItem(TOKEN_KEY)
  if (localStorage.getItem(OPT_OUT_KEY) || !('Notification' in window) || Notification.permission !== 'granted') return
  try {
    const cfg = await getConfig()
    if (!cfg.enabled) return
    const token = await fcmToken(cfg)
    // Re-register when the token rotated, or weekly so the server knows this device is still in use
    // (it re-checks devices silent for 30 days and drops dead ones).
    const syncedAt = Number(localStorage.getItem(SYNCED_KEY) || 0)
    if (token !== saved || Date.now() - syncedAt > 7 * 86400000) {
      await api.post('/api/push/subscribe', { token })
      localStorage.setItem(TOKEN_KEY, token)
      localStorage.setItem(SYNCED_KEY, String(Date.now()))
    }
  } catch {
    /* offline or logged out — retry next launch */
  }
}
