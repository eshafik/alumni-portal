import { Link, useSearchParams } from 'react-router-dom'
import { Ban, CircleCheck, Clock, XCircle } from 'lucide-react'
import { Button, Card } from '../../components/shared/ui'
import { useInstitution } from '../../hooks/useInstitution'

// Friendly account-status page (not an error page) used after Google sign-in / Google signup.
export default function AuthStatus() {
  const [params] = useSearchParams()
  const { institution } = useInstitution()
  const s = params.get('s')
  const isNew = params.get('new') === '1'

  const view =
    s === 'rejected'
      ? { icon: <XCircle size={44} className="text-red-500" />, title: 'Registration not approved', text: 'Your registration was not approved. If you think this is a mistake, please contact the association.' }
      : s === 'suspended'
        ? { icon: <Ban size={44} className="text-red-500" />, title: 'Account suspended', text: 'Your account is suspended. Please contact the association for help.' }
        : isNew
          ? { icon: <CircleCheck size={44} className="text-green-600" />, title: 'Thanks for joining!', text: "Your account is waiting for admin approval. We'll email you as soon as it's approved — then log in with Google or your email and password." }
          : { icon: <Clock size={44} className="text-amber-500" />, title: 'Waiting for approval', text: "Your account is waiting for admin approval. We'll email you as soon as it's ready." }

  return (
    <div className="max-w-md mx-auto py-12">
      <Card className="text-center py-8 px-6">
        <div className="flex justify-center">{view.icon}</div>
        <h1 className="mt-3 text-xl font-semibold text-slate-900">{view.title}</h1>
        <p className="mt-2 text-sm text-slate-600">{view.text}</p>
        <Link to="/" className="mt-6 inline-block">
          <Button>Back to home</Button>
        </Link>
        {(s === 'rejected' || s === 'suspended') && institution?.contactEmail && (
          <p className="mt-4 text-sm">
            <a href={`mailto:${institution.contactEmail}`} className="text-brand">
              {institution.contactEmail}
            </a>
          </p>
        )}
      </Card>
    </div>
  )
}
