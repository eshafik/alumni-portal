import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { Menu, X, ChevronLeft, ChevronDown, UserRound, Bell, Shield, LogOut } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useInstitution } from '../../hooks/useInstitution'
import { ROLE } from '../../types/api'
import { Avatar, Button } from '../shared/ui'
import { NotificationBell } from './NotificationBell'
import { PushPrompt } from './PushPrompt'
import { cn } from '../../lib/utils'

const PRIMARY_LINKS = 4 // shown inline on desktop; the rest go under "More"

const pill = (active: boolean) =>
  cn('rounded-full px-3 py-1.5 transition-colors', active ? 'bg-brand/10 text-brand font-medium' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900')

const menuItem = 'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100'

// Small click-to-open menu: closes on outside click, Escape, or choosing an item.
function Dropdown({ trigger, label, align = 'left', triggerClass, children }: { trigger: ReactNode; label: string; align?: 'left' | 'right'; triggerClass: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} className={triggerClass}>
        {trigger}
        <ChevronDown size={14} className={cn('transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div role="menu" onClick={() => setOpen(false)} className={cn('absolute top-full mt-2 min-w-[210px] rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg', align === 'right' ? 'right-0' : 'left-0')}>
          {children}
        </div>
      )}
    </div>
  )
}

// Public/anonymous visitors see only institutional content links; Alumni/Jobs/Business
// Directory/Students are member-only features (gated behind approved membership on the backend
// too) and only appear once logged in as an approved member. Order matches the requested nav
// order: Alumni, Jobs, Notices, Events, Business Directory, Students, Committee, Life Members, (Admin below).
const navLinks = [
  { to: '/directory', label: 'Alumni', memberOnly: true },
  { to: '/jobs', label: 'Jobs', memberOnly: true },
  { to: '/notices', label: 'Notices', memberOnly: false },
  { to: '/events', label: 'Events', memberOnly: false },
  { to: '/businesses', label: 'Business Directory', memberOnly: true },
  { to: '/students', label: 'Students', memberOnly: true },
  { to: '/committee', label: 'Committee', memberOnly: false },
  { to: '/life-members', label: 'Life Members', memberOnly: false },
]

export function Navbar() {
  const { user, logout } = useAuth()
  const { institution } = useInstitution()
  const [open, setOpen] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()
  const isApprovedMember = user?.status === 'approved'
  const isAdmin = user && (user.roleId === ROLE.SuperAdmin || user.roleId === ROLE.Admin || user.roleId === ROLE.Moderator)
  const links = navLinks.filter((l) => !l.memberOnly || isApprovedMember)
  const isTopLevel = location.pathname === '/'
  const split = links.length > PRIMARY_LINKS + 1
  const inlineLinks = split ? links.slice(0, PRIMARY_LINKS) : links
  const moreLinks = split ? links.slice(PRIMARY_LINKS) : []
  const moreActive = moreLinks.some((l) => location.pathname.startsWith(l.to))

  return (
    <>
      <header className="hidden md:block sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 lg:gap-10 px-4">
          <Link to="/" className="flex items-center gap-2.5 font-semibold text-brand text-lg shrink-0">
            {institution?.logoUrl ? <img src={institution.logoUrl} alt={institution.name} className="h-9 w-9 rounded object-contain" /> : null}
            <span className={institution?.logoUrl ? 'hidden lg:inline' : undefined}>{institution?.shortName || institution?.name || 'Alumni Portal'}</span>
          </Link>

          <nav className="flex flex-1 items-center gap-1 text-sm whitespace-nowrap">
            {inlineLinks.map((l) => (
              <NavLink key={l.to} to={l.to} className={({ isActive }) => pill(isActive)}>
                {l.label}
              </NavLink>
            ))}
            {moreLinks.length > 0 && (
              <Dropdown label="More pages" trigger="More" triggerClass={cn(pill(moreActive), 'flex items-center gap-1')}>
                {moreLinks.map((l) => (
                  <NavLink key={l.to} to={l.to} role="menuitem" className={({ isActive }) => cn(menuItem, isActive && 'bg-brand/10 text-brand font-medium')}>
                    {l.label}
                  </NavLink>
                ))}
              </Dropdown>
            )}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {user ? (
              <>
                {isApprovedMember && <NotificationBell />}
                <Dropdown
                  label="Account menu"
                  align="right"
                  triggerClass="flex items-center gap-1 rounded-full p-0.5 pr-1.5 text-slate-500 hover:bg-slate-100"
                  trigger={<Avatar name={user.fullName} url={user.avatarUrl} size="sm" />}
                >
                  <div className="px-3 pt-2 pb-2.5 mb-1 border-b border-slate-100">
                    <p className="truncate text-sm font-semibold text-slate-900">{user.fullName}</p>
                    <p className="truncate text-xs text-slate-500">{user.email}</p>
                  </div>
                  <Link to="/profile" role="menuitem" className={menuItem}>
                    <UserRound size={16} className="text-slate-400" /> My profile
                  </Link>
                  {isApprovedMember && (
                    <Link to="/settings/notifications" role="menuitem" className={menuItem}>
                      <Bell size={16} className="text-slate-400" /> Notification settings
                    </Link>
                  )}
                  {isAdmin && (
                    <Link to="/admin" role="menuitem" className={menuItem}>
                      <Shield size={16} className="text-slate-400" /> Admin panel
                    </Link>
                  )}
                  <div className="my-1 border-t border-slate-100" />
                  <button type="button" role="menuitem" onClick={logout} className={cn(menuItem, 'text-red-600 hover:bg-red-50')}>
                    <LogOut size={16} /> Log out
                  </button>
                </Dropdown>
              </>
            ) : (
              <>
                <Link to="/login">
                  <Button variant="ghost">Log in</Button>
                </Link>
                <Link to="/signup">
                  <Button>Join Alumni Community</Button>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Mobile app bar — slim, no text links/auth buttons; the bottom tab bar + More sheet
          own navigation on mobile now. A back chevron replaces the logo on non-home screens,
          matching how native apps show contextual back navigation instead of a persistent
          home link. */}
      <header
        className="md:hidden sticky top-0 z-40 flex items-center gap-3 border-b border-slate-200 bg-white/95 backdrop-blur px-4"
        style={{ paddingTop: 'var(--safe-top)', height: `calc(52px + var(--safe-top))` }}
      >
        {isTopLevel ? (
          <Link to="/" className="flex items-center gap-2 font-semibold text-brand">
            {institution?.logoUrl ? (
              <img src={institution.logoUrl} alt={institution.name} className="h-7 w-7 rounded object-contain" />
            ) : null}
            <span className="truncate">{institution?.shortName || institution?.name || 'Alumni Portal'}</span>
          </Link>
        ) : (
          <button onClick={() => navigate(-1)} className="flex items-center gap-1 -ml-1 p-1 text-slate-700" aria-label="Back">
            <ChevronLeft size={22} />
          </button>
        )}

        <div className="flex-1" />

        {user ? (
          <div className="flex items-center gap-1">
            {isApprovedMember && <NotificationBell />}
            <Link to="/profile" aria-label="My profile">
              <Avatar name={user.fullName} url={user.avatarUrl} size="sm" />
            </Link>
          </div>
        ) : (
          <button onClick={() => setOpen(!open)} className="p-1 text-slate-700" aria-label="Toggle menu">
            {open ? <X size={22} /> : <Menu size={22} />}
          </button>
        )}
      </header>

      {/* Minimal fallback panel for the one case the tab bar/More sheet don't cover: an
          anonymous visitor wanting Login/Signup without opening the full More sheet. Logged-in
          users get everything via the bottom tab bar's More button instead. */}
      {isApprovedMember && <PushPrompt />}

      {open && !user && (
        <div className="md:hidden fixed inset-x-0 top-[calc(52px+var(--safe-top))] z-40 border-b border-slate-200 bg-white px-4 py-3 flex flex-col gap-2 shadow-sm">
          <Link to="/login" onClick={() => setOpen(false)}>
            <Button variant="secondary" className="w-full">
              Log in
            </Button>
          </Link>
          <Link to="/signup" onClick={() => setOpen(false)}>
            <Button className="w-full">Join Alumni Community</Button>
          </Link>
        </div>
      )}
    </>
  )
}
