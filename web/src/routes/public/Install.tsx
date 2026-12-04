import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { CircleCheck, Compass, Copy, Download, Ellipsis, EllipsisVertical, ExternalLink, Loader2, Share, Share2, SquarePlus } from 'lucide-react'
import { useInstitution } from '../../hooks/useInstitution'
import { chromeIntentUrl, detectPlatform, isStandalone, useInstallPrompt } from '../../lib/pwaInstall'
import { Button, Card } from '../../components/shared/ui'

// Shareable "install the app" page (/install). Picks the shortest path for the visitor's device:
// one-tap native install where the browser allows it, an automatic hop into Chrome from Android
// in-app browsers, and an icon-led Share → Add to Home Screen guide on iOS (Apple offers no
// install API, so a guide is the only option there).
export default function Install() {
  const { institution } = useInstitution()
  const { canPrompt, installed, prompt } = useInstallPrompt()
  const [platform] = useState(detectPlatform)
  const [standalone] = useState(isStandalone)
  const [waited, setWaited] = useState(false) // give Chrome a moment to fire beforeinstallprompt
  const [copied, setCopied] = useState(false)
  const name = institution?.shortName || institution?.name || 'Alumni Portal'
  const shareUrl = `${location.origin}/install`

  useEffect(() => {
    const t = setTimeout(() => setWaited(true), 2500)
    return () => clearTimeout(t)
  }, [])

  // Facebook/Messenger/Instagram on Android can't install apps: jump straight into Chrome.
  useEffect(() => {
    if (platform === 'android-inapp') location.href = chromeIntentUrl(location.href)
  }, [platform])

  const copy = async () => {
    await navigator.clipboard?.writeText(shareUrl)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  const share = () =>
    navigator.share ? navigator.share({ title: name, text: `Install the ${name} app`, url: shareUrl }).catch(() => {}) : copy()

  let body: ReactNode
  if (standalone || installed) {
    body = (
      <>
        <CircleCheck size={44} className="mx-auto text-green-600" />
        <p className="mt-3 font-semibold text-slate-900">{installed ? 'Installed!' : 'App is installed'}</p>
        <p className="text-sm text-slate-500 mt-1">Find {name} on your home screen.</p>
        <Link to="/" className="inline-block mt-5">
          <Button>Open app</Button>
        </Link>
      </>
    )
  } else if (canPrompt) {
    body = (
      <button
        onClick={prompt}
        className="w-full rounded-2xl bg-brand text-white py-4 text-lg font-semibold shadow-lg shadow-brand/30 active:scale-[0.98] transition flex items-center justify-center gap-2 animate-pulse hover:animate-none"
      >
        <Download size={22} /> Install app
      </button>
    )
  } else if (platform === 'ios-safari' || platform === 'ios-other') {
    body = (
      <Steps
        intro="Apple doesn't allow one-tap install. Use Safari's own buttons, not this page:"
        steps={[
          {
            icon: <Share size={26} />,
            text: platform === 'ios-safari' ? 'Tap Share' : 'Tap Share in the address bar',
            hint: platform === 'ios-safari' ? <>Bottom bar, or <Ellipsis size={14} className="inline" /> then Share</> : undefined,
          },
          { icon: <SquarePlus size={26} />, text: 'Add to Home Screen', hint: 'Scroll down the list if needed' },
          { icon: <span className="text-base font-bold">Add</span>, text: 'Tap Add', hint: 'Top-right corner' },
        ]}
      />
    )
  } else if (platform === 'ios-inapp') {
    body = (
      <>
        <Steps
          steps={[
            { icon: <Ellipsis size={26} />, text: 'Tap the menu', hint: 'Top or bottom corner of this screen' },
            { icon: <Compass size={26} />, text: 'Open in Safari', hint: 'Then follow the steps there' },
          ]}
        />
        <Button variant="secondary" className="mt-4 w-full" onClick={copy}>
          <Copy size={15} className="mr-1.5" /> {copied ? 'Link copied, paste it in Safari' : 'Copy link'}
        </Button>
      </>
    )
  } else if (platform === 'android-inapp') {
    body = (
      <a
        href={chromeIntentUrl(location.href)}
        className="w-full rounded-2xl bg-brand text-white py-4 text-lg font-semibold shadow-lg shadow-brand/30 flex items-center justify-center gap-2"
      >
        <ExternalLink size={20} /> Open in Chrome to install
      </a>
    )
  } else if (!waited) {
    body = <Loader2 size={28} className="mx-auto animate-spin text-brand" />
  } else if (platform === 'android') {
    body = (
      <Steps
        steps={[
          { icon: <EllipsisVertical size={26} />, text: 'Tap the menu', hint: 'Top-right corner of the browser' },
          { icon: <Download size={26} />, text: 'Install app', hint: 'or "Add to Home screen"' },
        ]}
        footer="Already installed? Open it from your home screen."
      />
    )
  } else {
    body = (
      <Steps
        steps={[
          { icon: <Download size={26} />, text: 'Click the install icon', hint: 'Right side of the address bar (Chrome / Edge)' },
          { icon: <SquarePlus size={26} />, text: 'Safari on Mac', hint: 'File → Add to Dock' },
        ]}
        footer="Or open this page on your phone."
      />
    )
  }

  return (
    <div className="mx-auto max-w-sm py-8">
      <Card className="text-center py-8 px-6">
        {institution?.logoUrl ? (
          <img src={institution.logoUrl} alt="" className="w-20 h-20 mx-auto rounded-2xl object-contain shadow-sm" />
        ) : (
          <div className="w-20 h-20 mx-auto rounded-2xl bg-brand text-white flex items-center justify-center text-2xl font-bold">{name.slice(0, 2)}</div>
        )}
        <h1 className="mt-4 text-xl font-semibold text-slate-900">{name}</h1>
        <p className="text-sm text-slate-500 mt-1 mb-6">Get the app on your phone. Free, no app store needed.</p>
        {body}
      </Card>
      {!standalone && (
        <button onClick={share} className="mt-4 mx-auto flex items-center gap-1.5 text-sm text-slate-500 hover:text-brand">
          <Share2 size={14} /> {copied ? 'Link copied' : 'Share this page with friends'}
        </button>
      )}
    </div>
  )
}

// Instructions, deliberately NOT styled like buttons (no border/card): users tapped the old bordered
// steps expecting them to work. Browsers expose no API for these steps.
function Steps({ steps, footer, intro }: { steps: { icon: ReactNode; text: string; hint?: ReactNode }[]; footer?: string; intro?: string }) {
  return (
    <div className="text-left">
      {intro && <p className="mb-3 text-sm font-medium text-slate-700">{intro}</p>}
      <ol className="space-y-4 select-none">
        {steps.map((s, i) => (
          <li key={i} className="flex items-center gap-3">
            <span className="relative w-12 h-12 shrink-0 rounded-xl bg-brand/10 text-brand flex items-center justify-center">
              {s.icon}
              <span className="absolute -top-1.5 -left-1.5 w-5 h-5 rounded-full bg-brand text-white text-[11px] font-bold flex items-center justify-center">{i + 1}</span>
            </span>
            <span>
              <span className="block font-medium text-slate-800">{s.text}</span>
              {s.hint && <span className="block text-xs text-slate-500">{s.hint}</span>}
            </span>
          </li>
        ))}
      </ol>
      {footer && <p className="mt-3 text-xs text-slate-400 text-center">{footer}</p>}
    </div>
  )
}
