-- In-app notification feed for notices, events and jobs. No per-member fan-out rows: the feed is
-- read straight from the content tables. Per user we keep only a read cursor + preferences
-- (feed_state) and one row per item they actually opened (content_reads).
--
-- An item is unread when created_at > feed_state.read_before AND it has no content_reads row.
-- read_before starts at the user's first feed request, so content from before they joined never
-- shows as unread; "Mark all read" just moves it forward (one UPDATE, no per-item inserts).
CREATE TABLE IF NOT EXISTS feed_state (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    read_before TEXT NOT NULL DEFAULT (datetime('now')),
    notices INTEGER NOT NULL DEFAULT 1,
    events INTEGER NOT NULL DEFAULT 1,
    jobs INTEGER NOT NULL DEFAULT 1,
    push INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS content_reads (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    entity_type TEXT NOT NULL, -- notice|event|job
    entity_id INTEGER NOT NULL,
    read_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, entity_type, entity_id)
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_notices_created ON notices(created_at);
CREATE INDEX IF NOT EXISTS idx_events_created ON events(created_at);
CREATE INDEX IF NOT EXISTS idx_jobs_created ON job_posts(created_at);
