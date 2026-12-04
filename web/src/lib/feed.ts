import { useEffect, useSyncExternalStore } from 'react'
import { api } from '../api/client'
import { useAuth } from '../hooks/useAuth'
import { parseServerDate } from './utils'

export type FeedType = 'notice' | 'event' | 'job'

export interface FeedItem {
  type: FeedType
  id: number
  title: string
  subtitle: string
  link: string
  createdAt: string
  read: boolean
}

export interface FeedPreferences {
  notices: boolean
  events: boolean
  jobs: boolean
  push: boolean
}

export const feedApi = {
  list: (page: number) => api.get<{ items: FeedItem[]; unreadCount: number; preferences: FeedPreferences }>(`/api/feed?page=${page}`),
  markRead: (type: FeedType, id: number) => api.post('/api/feed/read', { type, id }),
  markAllRead: () => api.post('/api/feed/read-all'),
  getPreferences: () => api.get<FeedPreferences>('/api/feed/preferences'),
  savePreferences: (p: FeedPreferences) => api.put<FeedPreferences>('/api/feed/preferences', p),
}

// Single shared unread-count store, so the desktop and mobile bells (both mounted, one hidden
// by CSS) share one poller. The bell works with or without push. Every 15s while the tab is
// visible it asks GET /api/feed/version (a few bytes from server memory, no DB) and fetches the
// real unread count only when that changes; it also refreshes on load, page change and focus.
// Throttled so bursts of triggers (two bells, focus + visibility) cost one request.
const POLL_MS = 15 * 1000
const MIN_GAP_MS = 5 * 1000
let lastFetch = 0
let unread = 0
let timer: ReturnType<typeof setInterval> | null = null
let users = 0
const listeners = new Set<() => void>()

export function setUnread(n: number) {
  unread = n
  listeners.forEach((l) => l())
}

// force: skip the throttle (a push just arrived, preferences changed, items marked read).
export async function refreshUnread(force = false) {
  if (document.visibilityState !== 'visible') return
  if (!force && Date.now() - lastFetch < MIN_GAP_MS) return
  lastFetch = Date.now()
  try {
    setUnread((await api.get<{ unreadCount: number }>('/api/feed/unread-count')).unreadCount)
  } catch {
    /* offline or logged out — keep the last value */
  }
}

const onVisible = () => refreshUnread()

let seenVersion: number | null = null
async function checkVersion() {
  if (document.visibilityState !== 'visible') return
  try {
    const { v } = await api.get<{ v: number }>('/api/feed/version')
    if (seenVersion !== null && v !== seenVersion) refreshUnread(true)
    seenVersion = v
  } catch {
    /* offline — next tick retries */
  }
}

function start() {
  if (users++ > 0) return
  refreshUnread()
  checkVersion()
  timer = setInterval(checkVersion, POLL_MS)
  document.addEventListener('visibilitychange', onVisible)
  window.addEventListener('focus', onVisible)
}

function stop() {
  if (--users > 0) return
  if (timer) clearInterval(timer)
  timer = null
  document.removeEventListener('visibilitychange', onVisible)
  window.removeEventListener('focus', onVisible)
}

export function useUnreadCount(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    start()
    return stop
  }, [enabled])
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => unread,
  )
}

// Detail pages call this once the item has loaded: marks it read and refreshes the badge.
export function useMarkRead(type: FeedType, id: number | undefined) {
  const { user } = useAuth()
  const approved = user?.status === 'approved'
  useEffect(() => {
    if (!approved || !id) return
    feedApi.markRead(type, id).then(() => refreshUnread(true), () => {})
  }, [approved, type, id])
}

export function timeAgo(raw: string): string {
  const d = parseServerDate(raw)
  const s = Math.max(0, (Date.now() - d.getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d ago`
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}
