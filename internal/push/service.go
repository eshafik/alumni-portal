package push

import (
	"encoding/json"
	"log"
	"time"

	"github.com/jmoiron/sqlx"
)

// Categories map 1:1 to feed_state columns and to topics "<prefix>-<category>".
var Categories = []string{"notices", "events", "jobs"}

// Service ties the FCM client to this instance's topic prefix. A nil *Service = push disabled.
type Service struct {
	Client *Client
	Prefix string // e.g. "aated" — keeps instances sharing one Firebase project apart
	DB     *sqlx.DB
}

func (s *Service) topic(category string) string { return s.Prefix + "-" + category }

// Enqueue queues one topic message; the worker sends it. Cheap enough to call inline in a request.
func (s *Service) Enqueue(category, title, body, link, icon string) {
	if s == nil {
		return
	}
	data, _ := json.Marshal(map[string]string{"title": title, "body": body, "link": link, "icon": icon, "tag": category})
	if _, err := s.DB.Exec(`INSERT INTO push_outbox (topic, data) VALUES (?, ?)`, s.topic(category), string(data)); err != nil {
		log.Printf("push: enqueue failed: %v", err)
	}
}

// SyncUser (re)applies a user's category preferences to all their device tokens: subscribed to
// enabled categories, unsubscribed from disabled ones. Called after subscribe / pref changes.
func (s *Service) SyncUser(userID int64) {
	if s == nil {
		return
	}
	var tokens []string
	_ = s.DB.Select(&tokens, `SELECT token FROM push_tokens WHERE user_id = ?`, userID)
	if len(tokens) == 0 {
		return
	}
	prefs := map[string]bool{"notices": true, "events": true, "jobs": true}
	var row struct {
		Notices bool `db:"notices"`
		Events  bool `db:"events"`
		Jobs    bool `db:"jobs"`
	}
	if err := s.DB.Get(&row, `SELECT notices, events, jobs FROM feed_state WHERE user_id = ?`, userID); err == nil {
		prefs = map[string]bool{"notices": row.Notices, "events": row.Events, "jobs": row.Jobs}
	}
	dead := map[string]bool{}
	for _, c := range Categories {
		var bad []string
		var err error
		if prefs[c] {
			bad, err = s.Client.Subscribe(s.topic(c), tokens)
		} else {
			bad, err = s.Client.Unsubscribe(s.topic(c), tokens)
		}
		if err != nil {
			log.Printf("push: topic sync user=%d %s: %v", userID, c, err)
		}
		for _, t := range bad {
			dead[t] = true
		}
	}
	for t := range dead {
		_, _ = s.DB.Exec(`DELETE FROM push_tokens WHERE token = ?`, t)
	}
}

// RemoveTokens unsubscribes tokens from every topic (device turned push off / logged out).
func (s *Service) RemoveTokens(tokens []string) {
	if s == nil {
		return
	}
	for _, c := range Categories {
		if _, err := s.Client.Unsubscribe(s.topic(c), tokens); err != nil {
			log.Printf("push: unsubscribe %s: %v", c, err)
		}
	}
}

// Run drains push_outbox every interval. Single background goroutine, same shape as the mailer.
func (s *Service) Run(interval time.Duration, stop <-chan struct{}) {
	if s == nil {
		return
	}
	t := time.NewTicker(interval)
	defer t.Stop()
	var lastPrune time.Time
	for {
		select {
		case <-stop:
			return
		case <-t.C:
			s.drain()
			if time.Since(lastPrune) > 24*time.Hour {
				s.prune()
				lastPrune = time.Now()
			}
		}
	}
}

// prune runs daily: drops sent/abandoned outbox rows after 30 days, and re-checks every device
// token not refreshed in 30 days (the app re-sends its token on each launch, so a stale row means
// an unused device; SyncUser deletes the ones Google reports dead).
func (s *Service) prune() {
	_, _ = s.DB.Exec(`DELETE FROM push_outbox WHERE created_at < datetime('now', '-30 days') AND (sent_at IS NOT NULL OR attempts >= 5)`)
	var users []int64
	_ = s.DB.Select(&users, `SELECT DISTINCT user_id FROM push_tokens WHERE updated_at < datetime('now', '-30 days')`)
	for _, u := range users {
		s.SyncUser(u)
	}
}

func (s *Service) drain() {
	var rows []struct {
		ID    int64  `db:"id"`
		Topic string `db:"topic"`
		Data  string `db:"data"`
	}
	_ = s.DB.Select(&rows, `SELECT id, topic, data FROM push_outbox WHERE sent_at IS NULL AND attempts < 5 ORDER BY id LIMIT 20`)
	for _, r := range rows {
		var data map[string]string
		_ = json.Unmarshal([]byte(r.Data), &data)
		if err := s.Client.SendToTopic(r.Topic, data); err != nil {
			log.Printf("push: send id=%d topic=%s: %v", r.ID, r.Topic, err)
			_, _ = s.DB.Exec(`UPDATE push_outbox SET attempts = attempts + 1, last_error = ? WHERE id = ?`, err.Error(), r.ID)
			continue
		}
		_, _ = s.DB.Exec(`UPDATE push_outbox SET sent_at = datetime('now'), attempts = attempts + 1 WHERE id = ?`, r.ID)
	}
}
