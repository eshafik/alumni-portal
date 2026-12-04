import { api } from './client'
import type { User } from '../types/api'

export interface SignupPayload {
  fullName: string
  email: string
  phone: string
  password: string
  departmentId: number
  programId: number
  batchId: number
  bloodGroupId: number
  accountType: 'alumni' | 'student'
  currentDesignation?: string
  companyName?: string
  studentId?: string
  passingYear?: number
}

// cooldownSeconds is the server's authoritative "seconds until the next resend is allowed" —
// always present, and safe to display even for accounts that may not exist (it reflects OTP
// subsystem timing, not account state). The client-side countdown is seeded from this value
// rather than a hardcoded constant so it never drifts from what the server actually enforces.
export interface OTPResponse {
  message: string
  cooldownSeconds: number
}

export const authApi = {
  me: () => api.get<User>('/api/auth/me'),
  updateMe: (payload: {
    fullName: string
    phone: string
    bio: string
    currentLocation: string
    bloodGroupId: number | null
    avatarAttachmentId: number | null
    currentDesignation: string
    privacyEmail: boolean
    privacyPhone: boolean
    privacyLocation: boolean
    currentCompanyName: string
    linkedinUrl: string
    whatsappNumber: string
    websiteUrl: string
    privacyWhatsapp: boolean
    privacyCompany: boolean
  }) => api.put<{ message: string }>('/api/auth/me', payload),
  login: (email: string, password: string) => api.post<User>('/api/auth/login', { email, password }),
  logout: () => api.post('/api/auth/logout'),
  signup: (payload: SignupPayload) => api.post<OTPResponse>('/api/auth/signup', payload),
  verifyOtp: (email: string, code: string) =>
    api.post<{ message: string }>('/api/auth/otp/verify', { email, code }),
  resendOtp: (email: string) => api.post<OTPResponse>('/api/auth/otp/resend', { email }),
  forgotPassword: (email: string) => api.post<OTPResponse>('/api/auth/password/forgot', { email }),
  resetPassword: (email: string, code: string, newPassword: string) =>
    api.post<{ message: string }>('/api/auth/password/reset', { email, code, newPassword }),
  // Full-page navigation (not fetch): Google's consent screen can't run in a popup inside the
  // installed app, and the server answers with redirects.
  googleStartUrl: (next = '/', intent?: 'signup') =>
    `/api/auth/google/start?next=${encodeURIComponent(next)}${intent ? `&intent=${intent}` : ''}`,
  googlePending: () => api.get<{ email: string; name: string }>('/api/auth/google/pending'),
  googleSignup: (payload: Omit<SignupPayload, 'email'>) => api.post<{ status: string }>('/api/auth/google/signup', payload),
  changePassword: (currentPassword: string, newPassword: string) =>
    api.post<{ message: string }>('/api/auth/password/change', { currentPassword, newPassword }),
}
