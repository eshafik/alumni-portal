package handlers

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"strings"
	"time"

	"alumni-portal/internal/auth"
	"alumni-portal/internal/httpx"
	"alumni-portal/internal/models"
)

// GoogleAuthHandler implements "Continue with Google" (OAuth 2.0 authorization-code flow, done
// server-side with the stdlib). Matching is by Google-verified email:
//   - account exists  → same outcome as an email/password login (session, or a status page)
//   - no account      → a 15-minute signed cookie holds the Google identity while the member
//     chooses "try another account" or fills in the signup form (email locked, no OTP needed).
type GoogleAuthHandler struct {
	Auth         *AuthHandler
	ClientID     string
	ClientSecret string
	RedirectURL  string
	SigningKey   []byte // SESSION_SECRET; signs the pending-identity cookie
}

const (
	googleStateCookie   = "g_state"
	googlePendingCookie = "g_pending"
	googleCookiePath    = "/api/auth/google"
)

func (g *GoogleAuthHandler) Enabled() bool {
	return g != nil && g.ClientID != "" && g.ClientSecret != ""
}

func (g *GoogleAuthHandler) setCookie(w http.ResponseWriter, name, value string, maxAge int) {
	http.SetCookie(w, &http.Cookie{Name: name, Value: value, Path: googleCookiePath, HttpOnly: true,
		Secure: g.Auth.Secure, SameSite: http.SameSiteLaxMode, MaxAge: maxAge})
}

// safeNext keeps post-login redirects on this site (no "//evil.com" or absolute URLs).
func safeNext(next string) string {
	if !strings.HasPrefix(next, "/") || strings.HasPrefix(next, "//") || strings.HasPrefix(next, "/\\") {
		return "/"
	}
	return next
}

// Start: GET /api/auth/google/start?next=/path[&intent=signup] — redirects to Google's account
// chooser. intent=signup (button on the Signup page): if no account exists, skip the
// "already a member?" choice and go straight to the signup form.
func (g *GoogleAuthHandler) Start(w http.ResponseWriter, r *http.Request) {
	if !g.Enabled() {
		http.Redirect(w, r, "/login", http.StatusFound)
		return
	}
	b := make([]byte, 24)
	_, _ = rand.Read(b)
	state := base64.RawURLEncoding.EncodeToString(b)
	intent := ""
	if r.URL.Query().Get("intent") == "signup" {
		intent = "signup"
	}
	g.setCookie(w, googleStateCookie, state+"|"+url.QueryEscape(safeNext(r.URL.Query().Get("next")))+"|"+intent, 600)
	q := url.Values{
		"client_id":     {g.ClientID},
		"redirect_uri":  {g.RedirectURL},
		"response_type": {"code"},
		"scope":         {"openid email profile"},
		"state":         {state},
		"prompt":        {"select_account"}, // always show the chooser, so "try another account" works
	}
	http.Redirect(w, r, "https://accounts.google.com/o/oauth2/v2/auth?"+q.Encode(), http.StatusFound)
}

type googleIdentity struct {
	Email   string `json:"e"`
	Name    string `json:"n"`
	Expires int64  `json:"x"`
}

// exchange trades the code for an ID token. The token comes straight from Google over TLS, so
// per OpenID Connect Core 3.1.3.7 its signature need not be re-verified; the claims still are.
func (g *GoogleAuthHandler) exchange(code string) (googleIdentity, error) {
	resp, err := http.PostForm("https://oauth2.googleapis.com/token", url.Values{
		"code": {code}, "client_id": {g.ClientID}, "client_secret": {g.ClientSecret},
		"redirect_uri": {g.RedirectURL}, "grant_type": {"authorization_code"},
	})
	if err != nil {
		return googleIdentity{}, err
	}
	defer resp.Body.Close()
	var tok struct {
		IDToken string `json:"id_token"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&tok); err != nil || tok.IDToken == "" {
		return googleIdentity{}, errors.New("google: token exchange failed")
	}
	parts := strings.Split(tok.IDToken, ".")
	if len(parts) != 3 {
		return googleIdentity{}, errors.New("google: malformed id token")
	}
	raw, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return googleIdentity{}, err
	}
	var c struct {
		Iss           string `json:"iss"`
		Aud           string `json:"aud"`
		Exp           int64  `json:"exp"`
		Email         string `json:"email"`
		EmailVerified bool   `json:"email_verified"`
		Name          string `json:"name"`
	}
	if err := json.Unmarshal(raw, &c); err != nil {
		return googleIdentity{}, err
	}
	if (c.Iss != "accounts.google.com" && c.Iss != "https://accounts.google.com") || c.Aud != g.ClientID ||
		time.Now().Unix() > c.Exp || !c.EmailVerified || c.Email == "" {
		return googleIdentity{}, errors.New("google: id token rejected")
	}
	return googleIdentity{Email: strings.ToLower(strings.TrimSpace(c.Email)), Name: c.Name}, nil
}

func (g *GoogleAuthHandler) sign(payload string) string {
	m := hmac.New(sha256.New, g.SigningKey)
	m.Write([]byte(payload))
	return base64.RawURLEncoding.EncodeToString(m.Sum(nil))
}

func (g *GoogleAuthHandler) setPending(w http.ResponseWriter, id googleIdentity) {
	id.Expires = time.Now().Add(15 * time.Minute).Unix()
	raw, _ := json.Marshal(id)
	payload := base64.RawURLEncoding.EncodeToString(raw)
	g.setCookie(w, googlePendingCookie, payload+"."+g.sign(payload), 900)
}

func (g *GoogleAuthHandler) pending(r *http.Request) (googleIdentity, bool) {
	c, err := r.Cookie(googlePendingCookie)
	if err != nil {
		return googleIdentity{}, false
	}
	payload, sig, ok := strings.Cut(c.Value, ".")
	if !ok || !hmac.Equal([]byte(sig), []byte(g.sign(payload))) {
		return googleIdentity{}, false
	}
	raw, err := base64.RawURLEncoding.DecodeString(payload)
	var id googleIdentity
	if err != nil || json.Unmarshal(raw, &id) != nil || time.Now().Unix() > id.Expires {
		return googleIdentity{}, false
	}
	return id, true
}

// Callback: GET /api/auth/google/callback — Google redirects here with ?code&state (or ?error).
func (g *GoogleAuthHandler) Callback(w http.ResponseWriter, r *http.Request) {
	fail := func(reason string) { http.Redirect(w, r, "/login?google="+reason, http.StatusFound) }
	if !g.Enabled() {
		fail("error")
		return
	}
	c, err := r.Cookie(googleStateCookie)
	g.setCookie(w, googleStateCookie, "", -1)
	if r.URL.Query().Get("error") != "" { // member pressed Cancel / Back on Google's screen
		fail("cancelled")
		return
	}
	if err != nil {
		fail("expired")
		return
	}
	state, rest, _ := strings.Cut(c.Value, "|")
	nextEsc, intent, _ := strings.Cut(rest, "|")
	if subtle.ConstantTimeCompare([]byte(state), []byte(r.URL.Query().Get("state"))) != 1 {
		fail("expired")
		return
	}
	next, _ := url.QueryUnescape(nextEsc)

	id, err := g.exchange(r.URL.Query().Get("code"))
	if err != nil {
		fail("error")
		return
	}

	var u models.User
	err = g.Auth.DB.Get(&u, `SELECT * FROM users WHERE email = ? AND institution_id = (SELECT id FROM institutions LIMIT 1)`, id.Email)
	if errors.Is(err, sql.ErrNoRows) {
		g.setPending(w, id)
		dest := "/auth/google/new"
		if intent == "signup" {
			dest += "?from=signup"
		}
		http.Redirect(w, r, dest, http.StatusFound)
		return
	}
	if err != nil {
		fail("error")
		return
	}

	switch u.Status {
	case models.StatusApproved:
		if err := auth.CreateSession(w, g.Auth.DB, u.ID, r.UserAgent(), g.Auth.Secure); err != nil {
			fail("error")
			return
		}
		_, _ = g.Auth.DB.Exec(`UPDATE users SET last_login_at = datetime('now') WHERE id = ?`, u.ID)
		http.Redirect(w, r, safeNext(next), http.StatusFound)
	case models.StatusPendingVerification:
		// Google has just proven they own the email, so the OTP step is done.
		_, _ = g.Auth.DB.Exec(`UPDATE users SET status = ?, updated_at = datetime('now') WHERE id = ? AND status = ?`,
			models.StatusPendingApproval, u.ID, models.StatusPendingVerification)
		http.Redirect(w, r, "/auth/status?s=pending", http.StatusFound)
	case models.StatusPendingApproval:
		http.Redirect(w, r, "/auth/status?s=pending", http.StatusFound)
	case models.StatusRejected:
		http.Redirect(w, r, "/auth/status?s=rejected", http.StatusFound)
	default:
		http.Redirect(w, r, "/auth/status?s=suspended", http.StatusFound)
	}
}

// Pending: GET /api/auth/google/pending — the Google identity waiting for signup, if any.
func (g *GoogleAuthHandler) Pending(w http.ResponseWriter, r *http.Request) {
	id, ok := g.pending(r)
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Your Google sign-in has expired. Please continue with Google again.")
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]string{"email": id.Email, "name": id.Name})
}

// Signup: POST /api/auth/google/signup — same fields as email signup; the email comes from the
// signed Google cookie, never from the form. No OTP (Google verified the email); the account
// goes straight to admin approval.
func (g *GoogleAuthHandler) Signup(w http.ResponseWriter, r *http.Request) {
	id, ok := g.pending(r)
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Your Google sign-in has expired. Please continue with Google again.")
		return
	}
	var req signupRequest
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "invalid request body")
		return
	}
	req.Email = id.Email
	institutionID, ok := g.Auth.validateSignup(w, &req)
	if !ok {
		return
	}
	var taken string
	err := g.Auth.DB.Get(&taken, `SELECT CASE WHEN email = ? THEN 'email' ELSE 'phone' END FROM users
		WHERE institution_id = ? AND (email = ? OR phone = ?) LIMIT 1`, req.Email, institutionID, req.Email, req.Phone)
	switch {
	case err == nil && taken == "email":
		httpx.Error(w, http.StatusConflict, "An account with this email already exists. Please go back and log in.")
		return
	case err == nil:
		httpx.Error(w, http.StatusConflict, "This phone number is already used by another account. If it's yours, log in with that account (or use Forgot password).")
		return
	case !errors.Is(err, sql.ErrNoRows):
		httpx.Error(w, http.StatusInternalServerError, "signup failed")
		return
	}
	if code, msg := g.Auth.createAccount(req, institutionID, models.StatusPendingApproval); code != 0 {
		httpx.Error(w, code, msg)
		return
	}
	g.setCookie(w, googlePendingCookie, "", -1)
	httpx.JSON(w, http.StatusCreated, map[string]string{"status": models.StatusPendingApproval})
}
