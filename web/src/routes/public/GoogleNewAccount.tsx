import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, KeyRound, RefreshCw, UserPlus, Users } from 'lucide-react'
import { authApi } from '../../api/auth'
import { ApiError } from '../../api/client'
import { Button, Card, Loading } from '../../components/shared/ui'
import { GoogleLogo } from '../../components/auth/GoogleButton'
import { useInstitution } from '../../hooks/useInstitution'
import { SignupForm, type GoogleIdentity } from './Signup'

// Landing page after "Continue with Google" when no account uses that email. From the Login page:
// two clearly separated paths, "I'm already a member" (try the right account) or "I'm new" (sign
// up). From the Signup page (?from=signup) the member already said they're new: straight to the form.
export default function GoogleNewAccount() {
  const { institution } = useInstitution()
  const [identity, setIdentity] = useState<GoogleIdentity | null>(null)
  const [expired, setExpired] = useState(false)
  const fromSignup = useSearchParams()[0].get('from') === 'signup'
  const navigate = useNavigate()
  const [step, setStep] = useState<'choose' | 'form'>(fromSignup ? 'form' : 'choose')

  useEffect(() => {
    authApi
      .googlePending()
      .then(setIdentity)
      .catch((e) => setExpired(e instanceof ApiError))
  }, [])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [step])

  if (expired) {
    return (
      <div className="max-w-md mx-auto py-12">
        <Card className="text-center py-8">
          <h1 className="text-lg font-semibold text-slate-900">Your Google sign-in has expired</h1>
          <p className="mt-1 text-sm text-slate-500">For your security it only lasts 15 minutes. Please continue with Google again.</p>
          <a href={authApi.googleStartUrl('/', fromSignup ? 'signup' : undefined)} className="mt-5 inline-flex items-center gap-2 rounded-md border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-50">
            <GoogleLogo /> Continue with Google
          </a>
          <p className="mt-4 text-sm">
            <Link to="/login" className="text-brand">
              Log in with email instead
            </Link>
          </p>
        </Card>
      </div>
    )
  }
  if (!identity) return <Loading />

  if (step === 'form') {
    return (
      <div className="max-w-md mx-auto py-12">
        <button type="button" onClick={() => (fromSignup ? navigate('/signup') : setStep('choose'))} className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-brand">
          <ArrowLeft size={15} /> Back
        </button>
        <h1 className="text-2xl font-semibold text-center">Create your account</h1>
        <p className="mt-1 mb-6 text-center text-sm text-slate-500">Just a few details. An admin will approve your account.</p>
        <Card>
          <SignupForm google={identity} />
        </Card>
      </div>
    )
  }

  return (
    <div className="max-w-md mx-auto py-12">
      <div className="text-center">
        <p className="text-sm text-slate-500">No account found for</p>
        <p className="mt-1 inline-flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1 font-medium text-slate-800">
          <GoogleLogo size={16} /> {identity.email}
        </p>
      </div>

      <Card className="mt-6">
        <div className="flex gap-3">
          <span className="w-10 h-10 shrink-0 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center">
            <Users size={18} />
          </span>
          <div className="min-w-0">
            <h2 className="font-semibold text-slate-900">Already a member?</h2>
            <p className="mt-0.5 text-sm text-slate-600">You probably joined with a different email address. Use that one instead.</p>
          </div>
        </div>
        <div className="mt-4 space-y-2">
          <a
            href={authApi.googleStartUrl()}
            className="flex w-full items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw size={15} /> Try another Google account
          </a>
          <Link to="/login" className="flex w-full items-center justify-center gap-2 rounded-md px-4 py-2 text-sm font-medium text-brand hover:bg-brand/5">
            <KeyRound size={15} /> Log in with email & password
          </Link>
        </div>
      </Card>

      <Card className="mt-4 border-brand/30">
        <div className="flex gap-3">
          <span className="w-10 h-10 shrink-0 rounded-full bg-brand/10 text-brand flex items-center justify-center">
            <UserPlus size={18} />
          </span>
          <div className="min-w-0">
            <h2 className="font-semibold text-slate-900">New here?</h2>
            <p className="mt-0.5 text-sm text-slate-600">
              Create your account with <span className="font-medium text-slate-800">{identity.email}</span>.
            </p>
          </div>
        </div>
        <Button className="mt-4 w-full" onClick={() => setStep('form')}>
          Next <ArrowRight size={15} className="ml-1.5" />
        </Button>
      </Card>

      {institution?.contactEmail && (
        <p className="mt-6 text-center text-xs text-slate-500">
          Not sure which email you used?{' '}
          <a href={`mailto:${institution.contactEmail}`} className="text-brand">
            Contact us
          </a>
        </p>
      )}
    </div>
  )
}
