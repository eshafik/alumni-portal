-- Admin toggle: offer "Student" on the signup form. Off by default — alumni-only unless the
-- admin turns it on in Institution settings. Existing student accounts are unaffected.
ALTER TABLE institution_features ADD COLUMN allow_student_signup INTEGER NOT NULL DEFAULT 0;
