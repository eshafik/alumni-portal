import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { institutionApi } from '../api/directory'
import type { Institution } from '../types/api'
import { DEFAULT_TIMEZONE, setDisplayTimezone } from '../lib/utils'

interface InstitutionContextValue {
  institution: Institution | null
  stats: Record<string, number>
  timezone: string
  googleLogin: boolean
  loading: boolean
  refresh: () => Promise<void>
}

const InstitutionContext = createContext<InstitutionContextValue | null>(null)

export function InstitutionProvider({ children }: { children: ReactNode }) {
  const [institution, setInstitution] = useState<Institution | null>(null)
  const [stats, setStats] = useState<Record<string, number>>({})
  const [timezone, setTimezone] = useState(DEFAULT_TIMEZONE)
  const [googleLogin, setGoogleLogin] = useState(false)
  const [loading, setLoading] = useState(true)

  const refresh = async () => {
    try {
      const res = await institutionApi.get()
      setInstitution(res.institution)
      setStats(res.stats)
      setGoogleLogin(!!res.googleLogin)
      const tz = res.timezone || DEFAULT_TIMEZONE
      setTimezone(tz)
      setDisplayTimezone(tz)
      // Overrides the Tailwind @theme --color-brand token at runtime so admin-configured
      // branding applies site-wide without a rebuild.
      if (res.institution.themeColor) {
        document.documentElement.style.setProperty('--color-brand', res.institution.themeColor)
        document.documentElement.style.setProperty('--color-brand-dark', `color-mix(in srgb, ${res.institution.themeColor} 80%, black)`)
      }
      // Same runtime-override idea for the browser tab: index.html ships static "Alumni
      // Portal" title/favicon defaults so the tab isn't blank before this fetch resolves;
      // an admin-configured name/favicon takes over here without a rebuild.
      const title = res.institution.shortName || res.institution.name || 'Alumni Portal'
      document.title = title
      let titleMeta = document.querySelector<HTMLMetaElement>('meta[name="apple-mobile-web-app-title"]')
      if (!titleMeta) {
        titleMeta = document.createElement('meta')
        titleMeta.name = 'apple-mobile-web-app-title'
        document.head.appendChild(titleMeta)
      }
      titleMeta.content = title

      if (res.institution.faviconUrl) {
        let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
        if (!link) {
          link = document.createElement('link')
          link.rel = 'icon'
          document.head.appendChild(link)
        }
        link.href = res.institution.faviconUrl
      }
      // apple-touch-icon (home-screen install icon) prefers the logo over the favicon — a
      // favicon is tab-sized/detail-heavy and looks bad scaled up to a home-screen icon.
      const touchIconUrl = res.institution.logoUrl || res.institution.faviconUrl
      if (touchIconUrl) {
        let link = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]')
        if (!link) {
          link = document.createElement('link')
          link.rel = 'apple-touch-icon'
          document.head.appendChild(link)
        }
        link.href = touchIconUrl
      }
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <InstitutionContext.Provider value={{ institution, stats, timezone, loading, refresh, googleLogin }}>{children}</InstitutionContext.Provider>
  )
}

export function useInstitution() {
  const ctx = useContext(InstitutionContext)
  if (!ctx) throw new Error('useInstitution must be used within InstitutionProvider')
  return ctx
}

// Admin toggles (Institution Settings → Member fields). Anything but an explicit false counts
// as shown, so the fields stay visible while the institution is still loading.
export function useFieldSettings() {
  const { institution } = useInstitution()
  return {
    showDepartment: institution?.showDepartment !== false,
    askStudentId: institution?.askStudentId !== false,
    allowStudentSignup: institution?.allowStudentSignup === true,
  }
}
