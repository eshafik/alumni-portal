package handlers

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestSafeNext(t *testing.T) {
	for in, want := range map[string]string{"/jobs": "/jobs", "": "/", "//evil.com": "/", "/\\evil.com": "/", "https://evil.com": "/"} {
		if got := safeNext(in); got != want {
			t.Errorf("safeNext(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestPendingCookie(t *testing.T) {
	g := &GoogleAuthHandler{Auth: &AuthHandler{}, SigningKey: []byte("k")}
	rec := httptest.NewRecorder()
	g.setPending(rec, googleIdentity{Email: "a@b.com", Name: "A"})
	c := rec.Result().Cookies()[0]

	req := httptest.NewRequest("GET", "/", nil)
	req.AddCookie(c)
	if id, ok := g.pending(req); !ok || id.Email != "a@b.com" {
		t.Fatalf("valid cookie rejected: %v %v", id, ok)
	}

	payload, _, _ := strings.Cut(c.Value, ".")
	tampered := httptest.NewRequest("GET", "/", nil)
	tampered.AddCookie(&http.Cookie{Name: c.Name, Value: payload + "x." + g.sign(payload)})
	if _, ok := g.pending(tampered); ok {
		t.Fatal("tampered cookie accepted")
	}
	other := &GoogleAuthHandler{Auth: &AuthHandler{}, SigningKey: []byte("other")}
	if _, ok := other.pending(req); ok {
		t.Fatal("cookie signed with another key accepted")
	}
}
