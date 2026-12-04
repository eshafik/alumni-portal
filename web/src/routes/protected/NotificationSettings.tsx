import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BellRing, Briefcase, CalendarDays, Loader2, Megaphone } from 'lucide-react'
import { disablePush, enablePush, pushStatus, type PushStatus } from '../../lib/push'
import { feedApi, type FeedPreferences } from '../../lib/feed'
import { Card, Loading } from '../../components/shared/ui'
import { cn } from '../../lib/utils'

const ROWS: { key: keyof FeedPreferences; label: string; hint: string; icon: typeof Megaphone }[] = [
  { key: 'notices', label: 'Notices', hint: 'Announcements from the association', icon: Megaphone },
  { key: 'events', label: 'Events', hint: 'New events and get-togethers', icon: CalendarDays },
  { key: 'jobs', label: 'Jobs', hint: 'New job opportunities posted by members', icon: Briefcase },
]

export default function NotificationSettings() {
  const [prefs, setPrefs] = useState<FeedPreferences | null>(null)
  const [saved, setSaved] = useState(false)
  const [push, setPush] = useState<PushStatus | null>(null)
  const [pushBusy, setPushBusy] = useState(false)
  const [pushError, setPushError] = useState('')

  useEffect(() => {
    feedApi.getPreferences().then(setPrefs)
    pushStatus().then(setPush)
  }, [])

  const togglePush = async () => {
    setPushBusy(true)
    setPushError('')
    try {
      if (push === 'on') {
        await disablePush()
        setPush('off')
      } else {
        setPush(await enablePush())
      }
    } catch {
      setPushError("Couldn't turn on notifications on this device. Please try again.")
    } finally {
      setPushBusy(false)
    }
  }

  const toggle = async (key: keyof FeedPreferences) => {
    if (!prefs) return
    const next = { ...prefs, [key]: !prefs[key] }
    setPrefs(next)
    await feedApi.savePreferences(next)
    setSaved(true)
    setTimeout(() => setSaved(false), 1500)
  }

  return (
    <div className="mx-auto max-w-xl">
      <div className="mb-5">
        <h1 className="text-2xl font-semibold text-slate-900">Notification settings</h1>
        <p className="text-sm text-slate-500 mt-1">The bell always shows every new notice, event and job. Choose which ones also send a push alert. Changes save automatically.</p>
      </div>
      {push && push !== 'disabled-by-server' && push !== 'unsupported' && (
        <Card className="mb-4 p-0 overflow-hidden">
          <div className="flex items-center gap-3 px-5 py-4">
            <span className="w-10 h-10 shrink-0 rounded-full bg-brand/10 text-brand flex items-center justify-center">
              <BellRing size={18} />
            </span>
            <span className="flex-1 min-w-0">
              <span className="block font-medium text-slate-800">Push notifications on this device</span>
              <span className="block text-xs text-slate-500">
                {push === 'on' && 'Instant alerts, even when the portal is closed.'}
                {push === 'off' && 'Get instant alerts for the items you choose below.'}
                {push === 'denied' && 'Blocked in your browser. Allow notifications for this site in your browser settings, then reload.'}
                {push === 'needs-install' && (
                  <>
                    On iPhone/iPad, install the app first. <Link to="/install" className="text-brand font-medium">Install app</Link>
                  </>
                )}
              </span>
            </span>
            {(push === 'on' || push === 'off') &&
              (pushBusy ? (
                <Loader2 size={20} className="animate-spin text-slate-400" />
              ) : (
                <button
                  type="button"
                  role="switch"
                  aria-checked={push === 'on'}
                  aria-label="Push notifications on this device"
                  onClick={togglePush}
                  className={cn('relative w-11 h-6 shrink-0 rounded-full transition-colors', push === 'on' ? 'bg-brand' : 'bg-slate-300')}
                >
                  <span className={cn('absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform', push === 'on' && 'translate-x-5')} />
                </button>
              ))}
          </div>
          {pushError && <p className="px-5 pb-3 text-xs text-red-600">{pushError}</p>}
        </Card>
      )}
      <h2 className="mb-2 px-1 text-sm font-medium text-slate-700">Send push alerts for</h2>
      <Card className="p-0 overflow-hidden">
        {!prefs ? (
          <div className="py-10">
            <Loading />
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {ROWS.map((row) => (
              <li key={row.key}>
                <button type="button" onClick={() => toggle(row.key)} className="w-full flex items-center gap-3 px-5 py-4 text-left hover:bg-slate-50">
                  <span className="w-10 h-10 shrink-0 rounded-full bg-brand/10 text-brand flex items-center justify-center">
                    <row.icon size={18} />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block font-medium text-slate-800">{row.label}</span>
                    <span className="block text-xs text-slate-500">{row.hint}</span>
                  </span>
                  <span role="switch" aria-checked={prefs[row.key]} aria-label={row.label} className={cn('relative w-11 h-6 shrink-0 rounded-full transition-colors', prefs[row.key] ? 'bg-brand' : 'bg-slate-300')}>
                    <span className={cn('absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform', prefs[row.key] && 'translate-x-5')} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <p className={cn('mt-3 text-center text-xs text-green-600 transition-opacity', saved ? 'opacity-100' : 'opacity-0')}>Saved</p>
    </div>
  )
}
