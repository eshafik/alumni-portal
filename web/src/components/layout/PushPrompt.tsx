import { useEffect, useState } from 'react'
import { BellRing, X } from 'lucide-react'
import { enablePush, shouldPromptPush, snoozePushPrompt } from '../../lib/push'
import { Button } from '../shared/ui'

// One-tap prompt that turns on push (default-on). Browsers only show the permission dialog after a
// user tap, so this card provides that tap. Hidden once allowed, blocked, opted out, or snoozed.
export function PushPrompt() {
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    // Small delay so it never competes with the page's first paint.
    const t = setTimeout(() => shouldPromptPush().then(setShow), 2500)
    return () => clearTimeout(t)
  }, [])

  if (!show) return null

  const enable = async () => {
    setBusy(true)
    try {
      await enablePush()
    } catch {
      /* the settings page offers a retry */
    }
    setShow(false)
  }

  const later = () => {
    snoozePushPrompt()
    setShow(false)
  }

  return (
    <div
      role="dialog"
      aria-label="Turn on notifications"
      className="fixed z-50 inset-x-3 bottom-[calc(76px+var(--safe-bottom))] md:inset-x-auto md:right-6 md:bottom-6 md:w-96 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl"
    >
      <button type="button" onClick={later} aria-label="Not now" className="absolute top-2 right-2 p-1.5 rounded-full text-slate-400 hover:bg-slate-100">
        <X size={16} />
      </button>
      <div className="flex gap-3 pr-6">
        <span className="w-10 h-10 shrink-0 rounded-full bg-brand/10 text-brand flex items-center justify-center">
          <BellRing size={18} />
        </span>
        <div>
          <p className="font-medium text-slate-800">Turn on notifications</p>
          <p className="text-sm text-slate-500 mt-0.5">Get new notices, events and jobs instantly, even when the portal is closed.</p>
        </div>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="ghost" onClick={later}>
          Not now
        </Button>
        <Button onClick={enable} disabled={busy}>
          {busy ? 'Turning on…' : 'Turn on'}
        </Button>
      </div>
    </div>
  )
}
