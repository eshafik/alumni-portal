package httpx

import (
	"net"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"
)

// RateLimit allows n requests per window per client IP (fixed window), answering 429 beyond
// that. Used on auth endpoints, where nginx's general 10 req/s limit still allows ~860k password
// guesses a day and lets signup/forgot-password be abused to send email in bulk.
// ponytail: in-memory per process, resets on restart; fine for a single instance per site.
func RateLimit(n int, window time.Duration) func(http.Handler) http.Handler {
	type bucket struct {
		count int
		reset time.Time
	}
	var mu sync.Mutex
	buckets := map[string]*bucket{}
	lastSweep := time.Now()

	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			ip := ClientIP(r)
			now := time.Now()
			mu.Lock()
			if now.Sub(lastSweep) > window { // drop expired entries so the map can't grow forever
				for k, b := range buckets {
					if now.After(b.reset) {
						delete(buckets, k)
					}
				}
				lastSweep = now
			}
			b := buckets[ip]
			if b == nil || now.After(b.reset) {
				b = &bucket{reset: now.Add(window)}
				buckets[ip] = b
			}
			b.count++
			over, wait := b.count > n, b.reset.Sub(now)
			mu.Unlock()

			if over {
				w.Header().Set("Retry-After", strconv.Itoa(int(wait.Seconds())+1))
				Error(w, http.StatusTooManyRequests, "Too many attempts. Please wait a few minutes and try again.")
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

// ClientIP is the visitor's address. Behind nginx, the last X-Forwarded-For entry is the one
// nginx itself appended ($remote_addr, already resolved to the real visitor from Cloudflare's
// CF-Connecting-IP by set_real_ip_from) — earlier entries are client-supplied and spoofable.
func ClientIP(r *http.Request) string {
	if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
		parts := strings.Split(xff, ",")
		return strings.TrimSpace(parts[len(parts)-1])
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}
