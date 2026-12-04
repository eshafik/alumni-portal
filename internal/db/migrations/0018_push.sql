-- FCM web-push device tokens (one row per browser/device) and an outbox of topic messages.
-- Sending happens in a background worker (internal/push/worker.go), never inside a request.
CREATE TABLE IF NOT EXISTS push_tokens (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_push_tokens_user ON push_tokens(user_id);

CREATE TABLE IF NOT EXISTS push_outbox (
    id INTEGER PRIMARY KEY,
    topic TEXT NOT NULL,
    data TEXT NOT NULL, -- JSON object of string values
    attempts INTEGER NOT NULL DEFAULT 0,
    last_error TEXT NOT NULL DEFAULT '',
    sent_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_push_outbox_pending ON push_outbox(sent_at) WHERE sent_at IS NULL;
