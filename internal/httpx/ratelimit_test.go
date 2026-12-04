package httpx

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestRateLimit(t *testing.T) {
	h := RateLimit(2, time.Minute)(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {}))
	hit := func(xff string) int {
		req := httptest.NewRequest("POST", "/", nil)
		req.Header.Set("X-Forwarded-For", xff)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		return rec.Code
	}
	// Spoofed first entries must not create fresh buckets: nginx's appended last entry counts.
	if a, b, c := hit("1.1.1.1, 9.9.9.9"), hit("2.2.2.2, 9.9.9.9"), hit("3.3.3.3, 9.9.9.9"); a != 200 || b != 200 || c != 429 {
		t.Fatalf("want 200,200,429 got %d,%d,%d", a, b, c)
	}
	if hit("8.8.8.8") != 200 {
		t.Fatal("other IP should not be limited")
	}
}
