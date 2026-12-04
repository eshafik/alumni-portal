package handlers

import (
	"net/http"
	"strings"
	"sync/atomic"
	"time"

	"github.com/go-chi/chi/v5/middleware"
	"github.com/jmoiron/sqlx"

	"alumni-portal/internal/auth"
	"alumni-portal/internal/httpx"
	"alumni-portal/internal/models"
	"alumni-portal/internal/push"
)

// FeedHandler serves the notification bell: the newest notices, events and jobs, with per-user
// read marks. See migrations/0017_feed.sql for the read model (cursor + opened-item rows, no
// per-member fan-out).
type FeedHandler struct {
	DB   *sqlx.DB
	Push *push.Service
}

type feedState struct {
	ReadBefore string `db:"read_before" json:"-"`
	Notices    bool   `db:"notices" json:"notices"`
	Events     bool   `db:"events" json:"events"`
	Jobs       bool   `db:"jobs" json:"jobs"`
	Push       bool   `db:"push" json:"push"`
}

// One SELECT per category, all shaped alike so they can be UNION ALLed. ?1 = user id.
var feedSources = map[string]string{
	"notice": `SELECT 'notice' AS type, n.id, n.title, n.importance AS subtitle, '/notices/' || n.id AS link, n.created_at
		FROM notices n`,
	"event": `SELECT 'event' AS type, e.id, e.title, e.start_at AS subtitle, '/events/' || e.slug AS link, e.created_at
		FROM events e WHERE e.status = 'published'`,
	"job": `SELECT 'job' AS type, j.id, j.title, j.company_name AS subtitle, '/jobs/' || j.id AS link, j.created_at
		FROM job_posts j WHERE j.status = 'published'`,
}

func (h *FeedHandler) state(userID int64) feedState {
	// First call creates the row with read_before = now, so nothing older ever counts as unread.
	_, _ = h.DB.Exec(`INSERT OR IGNORE INTO feed_state (user_id) VALUES (?)`, userID)
	var s feedState
	_ = h.DB.Get(&s, `SELECT read_before, notices, events, jobs, push FROM feed_state WHERE user_id = ?`, userID)
	return s
}

// unionSQL returns the enabled sources as one derived table with a computed `read` column.
func unionSQL(s feedState) string {
	parts := []string{}
	for _, c := range []struct {
		on  bool
		key string
	}{{s.Notices, "notice"}, {s.Events, "event"}, {s.Jobs, "job"}} {
		if c.on {
			parts = append(parts, feedSources[c.key])
		}
	}
	if len(parts) == 0 {
		return ""
	}
	// r.read_at >= f.created_at: SQLite reuses the ids of deleted rows, so a read mark left over
	// from a deleted item must never mark a new item with the same id as read.
	return `(SELECT f.*, (f.created_at <= :rb OR EXISTS (SELECT 1 FROM content_reads r
		WHERE r.user_id = :uid AND r.entity_type = f.type AND r.entity_id = f.id
		AND r.read_at >= f.created_at)) AS read
		FROM (` + strings.Join(parts, " UNION ALL ") + `) f)`
}

func (h *FeedHandler) unreadCount(userID int64, s feedState) int {
	u := unionSQL(s)
	if u == "" {
		return 0
	}
	q, args, err := sqlx.Named(`SELECT COUNT(*) FROM `+u+` t WHERE t.read = 0`, map[string]any{"rb": s.ReadBefore, "uid": userID})
	if err != nil {
		return 0
	}
	var n int
	_ = h.DB.Get(&n, q, args...)
	return n
}

type feedItem struct {
	Type      string `db:"type" json:"type"`
	ID        int64  `db:"id" json:"id"`
	Title     string `db:"title" json:"title"`
	Subtitle  string `db:"subtitle" json:"subtitle"`
	Link      string `db:"link" json:"link"`
	CreatedAt string `db:"created_at" json:"createdAt"`
	Read      bool   `db:"read" json:"read"`
}

// List: GET /api/feed?page=N — newest first, 20 per page, plus the unread count.
func (h *FeedHandler) List(w http.ResponseWriter, r *http.Request) {
	u := auth.CurrentUser(r)
	s := h.state(u.ID)
	pg := httpx.ParsePagination(r)
	items := []feedItem{}
	if src := unionSQL(s); src != "" {
		q, args, err := sqlx.Named(`SELECT * FROM `+src+` t ORDER BY t.created_at DESC, t.id DESC LIMIT :lim OFFSET :off`,
			map[string]any{"rb": s.ReadBefore, "uid": u.ID, "lim": pg.PageSize, "off": pg.Offset})
		if err == nil {
			_ = h.DB.Select(&items, q, args...)
		}
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"items": items, "unreadCount": h.unreadCount(u.ID, s), "preferences": s})
}

// UnreadCount: GET /api/feed/unread-count — the cheap call the badge polls.
func (h *FeedHandler) UnreadCount(w http.ResponseWriter, r *http.Request) {
	u := auth.CurrentUser(r)
	httpx.JSON(w, http.StatusOK, map[string]int{"unreadCount": h.unreadCount(u.ID, h.state(u.ID))})
}

// MarkRead: POST /api/feed/read {type, id} — called when an item is opened.
func (h *FeedHandler) MarkRead(w http.ResponseWriter, r *http.Request) {
	u := auth.CurrentUser(r)
	var req struct {
		Type string `json:"type"`
		ID   int64  `json:"id"`
	}
	if err := httpx.DecodeJSON(r, &req); err != nil || req.ID <= 0 || feedSources[req.Type] == "" {
		httpx.Error(w, http.StatusBadRequest, "type and id are required")
		return
	}
	// Upsert read_at: a stale row from a deleted item with the same (reused) id must be refreshed.
	_, _ = h.DB.Exec(`INSERT INTO content_reads (user_id, entity_type, entity_id) VALUES (?, ?, ?)
		ON CONFLICT(user_id, entity_type, entity_id) DO UPDATE SET read_at = datetime('now')`, u.ID, req.Type, req.ID)
	httpx.JSON(w, http.StatusOK, map[string]string{"message": "ok"})
}

// MarkAllRead: POST /api/feed/read-all — moves the cursor to now; per-item rows become redundant.
func (h *FeedHandler) MarkAllRead(w http.ResponseWriter, r *http.Request) {
	u := auth.CurrentUser(r)
	h.state(u.ID)
	_, _ = h.DB.Exec(`UPDATE feed_state SET read_before = datetime('now') WHERE user_id = ?`, u.ID)
	_, _ = h.DB.Exec(`DELETE FROM content_reads WHERE user_id = ?`, u.ID)
	httpx.JSON(w, http.StatusOK, map[string]string{"message": "ok"})
}

// GetPreferences: GET /api/feed/preferences.
func (h *FeedHandler) GetPreferences(w http.ResponseWriter, r *http.Request) {
	httpx.JSON(w, http.StatusOK, h.state(auth.CurrentUser(r).ID))
}

// UpdatePreferences: PUT /api/feed/preferences {notices, events, jobs, push}.
func (h *FeedHandler) UpdatePreferences(w http.ResponseWriter, r *http.Request) {
	u := auth.CurrentUser(r)
	h.state(u.ID)
	var req feedState
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "invalid body")
		return
	}
	_, _ = h.DB.Exec(`UPDATE feed_state SET notices = ?, events = ?, jobs = ?, push = ? WHERE user_id = ?`,
		req.Notices, req.Events, req.Jobs, req.Push, u.ID)
	go h.Push.SyncUser(u.ID) // re-apply topic subscriptions on this user's devices
	httpx.JSON(w, http.StatusOK, req)
}

func noticePushTitle(n models.Notice) string {
	switch n.Importance {
	case "urgent":
		return "Urgent: " + n.Title
	case "important":
		return "Important: " + n.Title
	}
	return "New notice: " + n.Title
}

// eventPushBody: start date (wall-clock as entered, never re-timezoned) and venue.
func eventPushBody(e models.Event) string {
	body := e.StartAt
	if t, err := time.Parse("2006-01-02T15:04", e.StartAt); err == nil {
		body = t.Format("2 Jan 2006, 3:04 PM")
	}
	if e.Venue != "" {
		body += " · " + e.Venue
	}
	return body
}

// Near-real-time bell without websockets: an in-memory version number that changes whenever a
// notice, event or job is written. Open tabs poll GET /api/feed/version (no auth, no DB — a few
// bytes from memory) and only fetch their unread count when it changes.
// ponytail: per-process counter; fine for one process per instance, use a DB value if ever
// running several processes behind one site.
var feedVersion atomic.Int64

func init() { feedVersion.Store(time.Now().UnixMilli()) }

// FeedVersion: GET /api/feed/version
func FeedVersion(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, map[string]int64{"v": feedVersion.Load()})
}

var feedWritePrefixes = []string{"/api/notices", "/api/jobs", "/api/admin/events"}

// BumpFeedOnWrite bumps the version after any successful write under the notice/job/event APIs,
// so new paths are covered without remembering to call anything.
func BumpFeedOnWrite(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet || r.Method == http.MethodHead {
			next.ServeHTTP(w, r)
			return
		}
		ww := middleware.NewWrapResponseWriter(w, r.ProtoMajor)
		next.ServeHTTP(ww, r)
		if ww.Status() < 300 {
			for _, p := range feedWritePrefixes {
				if strings.HasPrefix(r.URL.Path, p) {
					feedVersion.Add(1)
					break
				}
			}
		}
	})
}
