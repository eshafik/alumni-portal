-- Admin toggles for optional member fields. No row = defaults (everything shown), so existing
-- installs behave exactly as before until an admin changes a setting. Kept as its own table (not
-- institutions columns) because institutions is read with SELECT * into models.Institution —
-- a new column there would break scans in an older binary after a rollback.
CREATE TABLE IF NOT EXISTS institution_features (
    institution_id INTEGER PRIMARY KEY REFERENCES institutions(id),
    show_department INTEGER NOT NULL DEFAULT 1, -- department + program fields everywhere
    ask_student_id INTEGER NOT NULL DEFAULT 1,  -- student ID field everywhere
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
