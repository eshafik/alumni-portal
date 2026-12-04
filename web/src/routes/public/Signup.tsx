import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { BadgeCheck, Loader2 } from 'lucide-react'
import { authApi } from '../../api/auth'
import { configApi } from '../../api/directory'
import { ApiError } from '../../api/client'
import type { Department, Program, Batch, BloodGroup } from '../../types/api'
import { Button, Card, Input } from '../../components/shared/ui'
import { PhoneInput } from '../../components/shared/PhoneInput'
import { useFieldSettings } from '../../hooks/useInstitution'
import { GoogleButton, OrDivider } from '../../components/auth/GoogleButton'
import { AuthTabs } from '../../components/auth/AuthTabs'

export default function Signup() {
  return (
    <div className="max-w-md mx-auto py-12">
      <h1 className="text-2xl font-semibold mb-6 text-center">Join the Alumni Community</h1>
      <Card>
        <AuthTabs />
        <GoogleButton label="Sign up with Google" intent="signup" />
        <OrDivider text="or sign up with email" />
        <SignupForm />
      </Card>
    </div>
  )
}

export interface GoogleIdentity {
  email: string
  name: string
}

// Shared by email signup and "sign up with Google" (google set: email locked and taken from the
// server-side Google cookie, no OTP step — the account goes straight to admin approval).
export function SignupForm({ google }: { google?: GoogleIdentity }) {
  const [accountType, setAccountType] = useState<'alumni' | 'student'>('alumni')
  const [fullName, setFullName] = useState(google?.name ?? '')
  const [email, setEmail] = useState(google?.email ?? '')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [departmentId, setDepartmentId] = useState('')
  const [programId, setProgramId] = useState('')
  const [batchId, setBatchId] = useState('')
  const [bloodGroupId, setBloodGroupId] = useState('')
  const [currentDesignation, setCurrentDesignation] = useState('')
  const [companyName, setCompanyName] = useState('')
  const [studentId, setStudentId] = useState('')
  const [passingYear, setPassingYear] = useState('')
  const [departments, setDepartments] = useState<Department[]>([])
  const [programs, setPrograms] = useState<Program[]>([])
  const [batches, setBatches] = useState<Batch[]>([])
  const [bloodGroups, setBloodGroups] = useState<BloodGroup[]>([])
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()
  const { showDepartment, askStudentId, allowStudentSignup } = useFieldSettings()

  useEffect(() => {
    configApi.departments().then((d) => setDepartments(d ?? []))
    configApi.bloodGroups().then((bg) => setBloodGroups(bg ?? []))
  }, [])
  useEffect(() => {
    if (departmentId) configApi.programs(Number(departmentId)).then((p) => setPrograms(p ?? []))
    else setPrograms([])
    setProgramId('')
  }, [departmentId])
  useEffect(() => {
    // Department/program hidden: list every active batch; the server takes the program from it.
    if (!showDepartment) configApi.batches().then((b) => setBatches(b ?? []))
    else if (programId) configApi.batches(Number(programId)).then((b) => setBatches(b ?? []))
    else setBatches([])
    setBatchId('')
  }, [programId, showDepartment])

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const payload = {
        fullName,
        phone,
        password,
        accountType,
        departmentId: showDepartment ? Number(departmentId) : 0,
        programId: showDepartment ? Number(programId) : 0,
        batchId: Number(batchId),
        bloodGroupId: Number(bloodGroupId),
        studentId: askStudentId ? studentId : '',
        ...(accountType === 'alumni'
          ? { currentDesignation, companyName, passingYear: Number(passingYear) }
          : {}),
      }
      if (google) {
        await authApi.googleSignup(payload)
        navigate('/auth/status?s=pending&new=1')
        return
      }
      const res = await authApi.signup({ ...payload, email })
      setMessage('Account created! Check your email for a verification code.')
      setTimeout(
        () => navigate(`/verify-otp?email=${encodeURIComponent(email)}`, { state: { cooldownSeconds: res.cooldownSeconds } }),
        1200,
      )
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Signup failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <fieldset disabled={loading} className="space-y-4">
        {allowStudentSignup && (
          <div>
            <p className="mb-1.5 text-sm font-medium text-slate-700">I'm joining as</p>
            <div className="flex gap-2">
              {(['alumni', 'student'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setAccountType(t)}
                  className={`flex-1 rounded-md border py-2 text-sm font-medium capitalize disabled:opacity-50 ${accountType === t ? 'border-brand bg-blue-50 text-brand' : 'border-slate-300 text-slate-600'}`}
                >
                  {t}
                </button>
              ))}
              </div>
          </div>
        )}
        <Input placeholder="Full name" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
        {google ? (
          <div className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
            <span className="truncate text-slate-700">{google.email}</span>
            <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-green-700">
              <BadgeCheck size={14} /> Verified by Google
            </span>
          </div>
        ) : (
          <Input type="email" placeholder="Email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        )}
        <PhoneInput required value={phone} onChange={setPhone} />
        <div>
          <Input
            type="password"
            placeholder={google ? 'Create a password (min 8 characters)' : 'Password (min 8 characters)'}
            required
            minLength={8}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {google && <p className="mt-1 text-xs text-slate-500">So you can also log in with your email and password, without Google.</p>}
        </div>

        {showDepartment && (
          <>
            <select className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" required value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
              <option value="">Select department</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <select className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" required value={programId} onChange={(e) => setProgramId(e.target.value)} disabled={!departmentId}>
              <option value="">Select program</option>
              {programs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </>
        )}
        <select className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" required value={batchId} onChange={(e) => setBatchId(e.target.value)} disabled={showDepartment && !programId}>
          <option value="">Select batch</option>
          {batches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.label || `${b.startYear}-${b.endYear}`}
            </option>
          ))}
        </select>
        <select className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" required value={bloodGroupId} onChange={(e) => setBloodGroupId(e.target.value)}>
          <option value="">Select blood group</option>
          {bloodGroups.map((bg) => (
            <option key={bg.id} value={bg.id}>
              {bg.name}
            </option>
          ))}
        </select>

        {askStudentId && (
          <Input
            placeholder={accountType === 'student' ? 'Student ID' : 'Student ID (optional)'}
            required={accountType === 'student'}
            value={studentId}
            onChange={(e) => setStudentId(e.target.value)}
          />
        )}

        {accountType === 'alumni' && (
          <>
            <Input type="number" placeholder="Passing year" required value={passingYear} onChange={(e) => setPassingYear(e.target.value)} />
            <Input placeholder="Current designation (optional)" value={currentDesignation} onChange={(e) => setCurrentDesignation(e.target.value)} />
            <Input placeholder="Current organization (optional)" value={companyName} onChange={(e) => setCompanyName(e.target.value)} />
          </>
        )}
      </fieldset>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {message && <p className="text-sm text-green-600">{message}</p>}
      <Button type="submit" className="w-full" disabled={loading}>
        {loading && <Loader2 size={15} className="animate-spin mr-1.5" />}
        {loading ? 'Creating account...' : google ? 'Create my account' : 'Create account'}
      </Button>
    </form>
  )
}
