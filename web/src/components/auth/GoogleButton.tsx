import { useState } from 'react'
import { Copy, ExternalLink } from 'lucide-react'
import { authApi } from '../../api/auth'
import { useInstitution } from '../../hooks/useInstitution'
import { detectPlatform } from '../../lib/pwaInstall'

export function GoogleLogo({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  )
}

// "Continue with Google" — a plain link (full-page redirect), so it also works inside the
// installed app. Google refuses sign-in inside Facebook/Messenger/Instagram browsers, so there
// we explain how to open the page in a real browser instead of showing a button that fails.
export function GoogleButton({ label = 'Continue with Google', next = '/', intent }: { label?: string; next?: string; intent?: 'signup' }) {
  const { googleLogin } = useInstitution()
  const [copied, setCopied] = useState(false)
  if (!googleLogin) return null

  const platform = detectPlatform()
  if (platform === 'ios-inapp' || platform === 'android-inapp') {
    const copy = async () => {
      await navigator.clipboard?.writeText(location.href)
      setCopied(true)
    }
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
        <p className="font-medium">To use Google sign-in, open this page in {platform === 'ios-inapp' ? 'Safari' : 'Chrome'}.</p>
        <p className="mt-1 text-amber-800">Google doesn't allow it inside Facebook, Messenger or Instagram. You can still log in with email and password below.</p>
        <button type="button" onClick={copy} className="mt-2 inline-flex items-center gap-1.5 font-medium text-amber-900 underline">
          {copied ? <ExternalLink size={14} /> : <Copy size={14} />} {copied ? 'Link copied — paste it in your browser' : 'Copy link'}
        </button>
      </div>
    )
  }

  return (
    <a
      href={authApi.googleStartUrl(next, intent)}
      className="flex w-full items-center justify-center gap-3 rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 active:scale-[0.99]"
    >
      <GoogleLogo /> {label}
    </a>
  )
}

export function OrDivider({ text = 'or' }: { text?: string }) {
  const { googleLogin } = useInstitution()
  if (!googleLogin) return null
  return (
    <div className="my-5 flex items-center gap-3 text-xs uppercase tracking-wide text-slate-400">
      <span className="h-px flex-1 bg-slate-200" />
      {text}
      <span className="h-px flex-1 bg-slate-200" />
    </div>
  )
}
