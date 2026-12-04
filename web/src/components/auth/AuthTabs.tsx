import { NavLink } from 'react-router-dom'
import { cn } from '../../lib/utils'

// "Log in | Join" switch shown on both auth pages, so whichever one a visitor lands on, the
// other is one obvious tap away.
export function AuthTabs() {
  const tab = ({ isActive }: { isActive: boolean }) =>
    cn('flex-1 rounded-lg py-2 text-center text-sm font-medium transition-colors', isActive ? 'bg-white text-brand shadow-sm' : 'text-slate-500 hover:text-slate-800')
  return (
    <div className="mb-6 flex gap-1 rounded-xl bg-slate-100 p-1">
      <NavLink to="/login" replace className={tab}>
        Log in
      </NavLink>
      <NavLink to="/signup" replace className={tab}>
        Join
      </NavLink>
    </div>
  )
}
