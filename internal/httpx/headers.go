package httpx

import "net/http"

// SecurityHeaders adds browser-side protections to every response. No full Content-Security-
// Policy (Firebase/Google scripts would need a careful allowlist); frame-ancestors alone stops
// clickjacking. HSTS only in production, where Cloudflare always serves HTTPS.
func SecurityHeaders(production bool) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			h := w.Header()
			h.Set("X-Frame-Options", "DENY")
			h.Set("Content-Security-Policy", "frame-ancestors 'none'")
			h.Set("X-Content-Type-Options", "nosniff")
			h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
			h.Set("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
			if production {
				h.Set("Strict-Transport-Security", "max-age=15552000") // 180 days
			}
			next.ServeHTTP(w, r)
		})
	}
}
