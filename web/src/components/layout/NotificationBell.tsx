import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Bell, Briefcase, CalendarDays, CheckCheck, Loader2, Megaphone, Settings2 } from 'lucide-react'
import { feedApi, refreshUnread, setUnread, timeAgo, useUnreadCount, type FeedItem, type FeedType } from '../../lib/feed'
import { cn } from '../../lib/utils'
import { initPush } from '../../lib/push'

const TYPE_META: Record<FeedType, { icon: typeof Bell; label: string; tone: string }> = {
  notice: { icon: Megaphone, label: 'Notice', tone: 'bg-amber-50 text-amber-600' },
  event: { icon: CalendarDays, label: 'Event', tone: 'bg-emerald-50 text-emerald-600' },
  job: { icon: Briefcase, label: 'Job', tone: 'bg-sky-50 text-sky-600' },
}

function subtitle(item: FeedItem) {
  if (item.type === 'notice') return item.subtitle === 'normal' ? '' : item.subtitle === 'urgent' ? 'Urgent' : 'Important'
  if (item.type === 'event') {
    // start_at is a user-entered wall-clock value — shown as-is, never re-timezoned.
    const d = new Date(item.subtitle.replace(' ', 'T'))
    return isNaN(d.getTime()) ? '' : 'on ' + d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
  }
  return item.subtitle
}

export function NotificationBell() {
  const unread = useUnreadCount(true)
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<FeedItem[]>([])
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(false)
  const location = useLocation()

  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    setOpen(false)
    refreshUnread() // every page change re-checks the count (throttled), push or no push
  }, [location.pathname])
  useEffect(() => {
    initPush()
  }, [])

  // Close on outside press and on Escape. A document listener (not a full-screen overlay div):
  // the header's backdrop-blur makes `position: fixed` children relative to the header, so an
  // overlay would only cover the header strip.
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        buttonRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const load = async (p: number) => {
    setLoading(true)
    try {
      const res = await feedApi.list(p)
      setItems((prev) => (p === 1 ? res.items : [...prev, ...res.items]))
      setHasMore(res.items.length === 20)
      setUnread(res.unreadCount)
      setPage(p)
    } finally {
      setLoading(false)
    }
  }

  const toggleOpen = () => {
    if (!open) load(1)
    setOpen(!open)
  }

  const markAll = async () => {
    await feedApi.markAllRead()
    setItems((prev) => prev.map((i) => ({ ...i, read: true })))
    setUnread(0)
  }

  const openItem = (item: FeedItem) => {
    if (!item.read) feedApi.markRead(item.type, item.id).then(() => refreshUnread(true), () => {})
  }

  return (
    <div className="relative" ref={rootRef}>
      <button
        ref={buttonRef}
        onClick={toggleOpen}
        title="Notifications"
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={cn(
          'relative p-2 rounded-full cursor-pointer transition-colors outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2',
          open ? 'bg-brand/10 text-brand' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
        )}
      >
        <Bell size={20} className={cn(unread > 0 && !open && 'origin-top animate-[bell-ring_1s_ease-in-out_1]')} />
        {unread > 0 && (
          <span className="absolute top-0.5 right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 ring-2 ring-white text-white text-[10px] font-bold leading-[18px] text-center">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {open && (
        <>
          <div
            role="dialog"
            aria-label="Notifications"
            className={cn(
              'z-50 flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl',
              'fixed left-12 right-2 ml-auto max-w-[380px] top-[calc(56px+var(--safe-top))] max-h-[calc(100dvh-140px-var(--safe-top)-var(--safe-bottom))]',
              'md:absolute md:inset-x-auto md:right-0 md:top-full md:mt-2 md:w-96 md:max-h-[70vh]',
            )}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
              <p className="font-semibold text-slate-900">Notifications</p>
              {unread > 0 && (
                <button onClick={markAll} className="flex items-center gap-1 text-xs font-medium text-brand hover:underline">
                  <CheckCheck size={14} /> Mark all read
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto">
              {items.length === 0 && loading ? (
                <div className="py-10 flex justify-center">
                  <Loader2 size={20} className="animate-spin text-slate-400" />
                </div>
              ) : items.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">No notifications yet.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {items.map((item) => {
                    const meta = TYPE_META[item.type]
                    const sub = subtitle(item)
                    return (
                      <li key={`${item.type}-${item.id}`}>
                        <Link
                          to={item.link}
                          onClick={() => openItem(item)}
                          className={cn('flex gap-3 px-4 py-3 hover:bg-slate-50', !item.read && 'bg-brand/5')}
                        >
                          <span className={cn('w-9 h-9 shrink-0 rounded-full flex items-center justify-center', meta.tone)}>
                            <meta.icon size={16} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className={cn('block text-sm leading-snug line-clamp-2', item.read ? 'text-slate-600' : 'font-semibold text-slate-900')}>
                              {item.title}
                            </span>
                            <span className="block text-xs text-slate-400 mt-0.5 truncate">
                              {meta.label}
                              {sub && (item.type === 'event' ? ` ${sub}` : ` · ${sub}`)} · {timeAgo(item.createdAt)}
                            </span>
                          </span>
                          {!item.read && <span className="mt-1.5 w-2.5 h-2.5 shrink-0 rounded-full bg-brand" aria-label="Unread" />}
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              )}
              {hasMore && (
                <button onClick={() => load(page + 1)} disabled={loading} className="w-full py-3 text-sm font-medium text-brand hover:bg-slate-50">
                  {loading ? 'Loading…' : 'Show more'}
                </button>
              )}
            </div>

            <Link
              to="/settings/notifications"
              className="flex items-center justify-center gap-1.5 border-t border-slate-100 bg-slate-50/70 px-4 py-3 text-sm font-medium text-slate-600 hover:text-brand"
            >
              <Settings2 size={15} /> Notification settings
            </Link>
          </div>
        </>
      )}
    </div>
  )
}
