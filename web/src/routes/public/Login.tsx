import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { authApi } from '../../api/auth'
import { ApiError } from '../../api/client'
import { useAuth } from '../../hooks/useAuth'
import { Button, Card, Input } from '../../components/shared/ui'
import { GoogleButton, OrDivider } from '../../components/auth/GoogleButton'
import { AuthTabs } from '../../components/auth/AuthTabs'

// Shown after returning from Google without a login (see GoogleAuthHandler.Callback).
const GOOGLE_MESSAGES: Record<string, string> = {
  cancelled: 'Google sign-in was cancelled. Try again, or log in with your email and password.',
  expired: 'Your Google sign-in took too long. Please continue with Google again.',
  error: "We couldn't sign you in with Google. Please try again, or log in with your email and password.",
}

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const { refresh } = useAuth()
  const navigate = useNavigate()
  const googleMessage = GOOGLE_MESSAGES[useSearchParams()[0].get('google') ?? '']

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      await authApi.login(email, password)
      await refresh()
      navigate('/')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Login failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="max-w-sm mx-auto py-12">
      <h1 className="text-2xl font-semibold text-center">Welcome</h1>
      <p className="mt-1 mb-6 text-center text-sm text-slate-500">Log in, or tap Join if you're new.</p>
      <Card>
        <AuthTabs />
        {googleMessage && <p className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">{googleMessage}</p>}
        <GoogleButton />
        <OrDivider text="or log in with email" />
        <form onSubmit={onSubmit} className="space-y-4">
          <fieldset disabled={loading} className="space-y-4">
            <div>
              <label className="text-sm font-medium block mb-1">Email</label>
              <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div>
              <label className="text-sm font-medium block mb-1">Password</label>
              <Input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
          </fieldset>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <Button type="submit" className="w-full" disabled={loading}>
            {loading && <Loader2 size={15} className="animate-spin mr-1.5" />}
            {loading ? 'Logging in...' : 'Log in'}
          </Button>
        </form>
        <p className="mt-4 text-sm text-center">
          <Link to="/forgot-password" className="text-brand">
            Forgot password?
          </Link>
        </p>
        <div className="mt-6 border-t border-slate-100 pt-5 text-center">
          <p className="text-sm text-slate-500">New here?</p>
          <Link to="/signup" replace>
            <Button variant="secondary" className="mt-2 w-full">
              Create an account
            </Button>
          </Link>
        </div>
      </Card>
    </div>
  )
}
