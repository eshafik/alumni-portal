package handlers

import (
	"net/http"

	"github.com/jmoiron/sqlx"

	"alumni-portal/internal/auth"
	"alumni-portal/internal/config"
	"alumni-portal/internal/httpx"
	"alumni-portal/internal/push"
)

// PushHandler registers browser/device FCM tokens. Topic (un)subscription runs in a goroutine so
// the request returns immediately.
type PushHandler struct {
	DB   *sqlx.DB
	Push *push.Service
	Cfg  config.Config
}

// Config: GET /api/push/config — public Firebase web config (not secret) or {enabled:false}.
func (h *PushHandler) Config(w http.ResponseWriter, r *http.Request) {
	if h.Push == nil || h.Cfg.FirebaseAppID == "" || h.Cfg.FirebaseVAPIDKey == "" {
		httpx.JSON(w, http.StatusOK, map[string]any{"enabled": false})
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{
		"enabled":           true,
		"apiKey":            h.Cfg.FirebaseAPIKey,
		"projectId":         h.Cfg.FirebaseProjectID,
		"messagingSenderId": h.Cfg.FirebaseSenderID,
		"appId":             h.Cfg.FirebaseAppID,
		"vapidKey":          h.Cfg.FirebaseVAPIDKey,
	})
}

type tokenRequest struct {
	Token string `json:"token"`
}

// Subscribe: POST /api/push/subscribe {token}
func (h *PushHandler) Subscribe(w http.ResponseWriter, r *http.Request) {
	u := auth.CurrentUser(r)
	var req tokenRequest
	if err := httpx.DecodeJSON(r, &req); err != nil || req.Token == "" || len(req.Token) > 4096 {
		httpx.Error(w, http.StatusBadRequest, "token is required")
		return
	}
	if h.Push == nil {
		httpx.Error(w, http.StatusServiceUnavailable, "push notifications are not configured")
		return
	}
	// A token moves to whoever is logged in on that device now.
	_, _ = h.DB.Exec(`INSERT INTO push_tokens (token, user_id) VALUES (?, ?)
		ON CONFLICT(token) DO UPDATE SET user_id = excluded.user_id, updated_at = datetime('now')`, req.Token, u.ID)
	_, _ = h.DB.Exec(`INSERT OR IGNORE INTO feed_state (user_id) VALUES (?)`, u.ID)
	go h.Push.SyncUser(u.ID)
	httpx.JSON(w, http.StatusOK, map[string]string{"message": "subscribed"})
}

// Unsubscribe: POST /api/push/unsubscribe {token} — device turned push off or logged out.
func (h *PushHandler) Unsubscribe(w http.ResponseWriter, r *http.Request) {
	u := auth.CurrentUser(r)
	var req tokenRequest
	if err := httpx.DecodeJSON(r, &req); err != nil || req.Token == "" {
		httpx.Error(w, http.StatusBadRequest, "token is required")
		return
	}
	res, _ := h.DB.Exec(`DELETE FROM push_tokens WHERE token = ? AND user_id = ?`, req.Token, u.ID)
	if n, _ := res.RowsAffected(); n > 0 {
		go h.Push.RemoveTokens([]string{req.Token})
	}
	httpx.JSON(w, http.StatusOK, map[string]string{"message": "unsubscribed"})
}
