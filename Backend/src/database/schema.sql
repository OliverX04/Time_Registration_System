PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS session_revision (
    singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_account (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    student_number TEXT UNIQUE,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('INTERN', 'SUPERVISOR')),
    is_enabled INTEGER NOT NULL DEFAULT 1 CHECK (is_enabled IN (0, 1)),
    expected_weekly_hours REAL NOT NULL DEFAULT 37
        CHECK (expected_weekly_hours > 0 AND expected_weekly_hours <= 168),
    working_days TEXT NOT NULL DEFAULT '[1,2,3,4,5]'
);

CREATE TABLE IF NOT EXISTS account_security (
    user_id TEXT PRIMARY KEY REFERENCES user_account(id) ON DELETE CASCADE,
    session_version INTEGER NOT NULL DEFAULT 0,
    reset_hash TEXT UNIQUE,
    expires_at TEXT,
    requested_at TEXT
);

CREATE TABLE IF NOT EXISTS supervisor_invitation (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    issued_by_user_id TEXT NOT NULL REFERENCES user_account(id),
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    used_at TEXT
);

CREATE TABLE IF NOT EXISTS internship (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    intern_id TEXT NOT NULL,
    started_at TEXT NOT NULL,
    ended_at TEXT,
    outcome TEXT CHECK (outcome IN ('COMPLETED', 'DISCONTINUED')),
    FOREIGN KEY (intern_id) REFERENCES user_account(id)
);

CREATE TABLE IF NOT EXISTS report_schedule (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    singleton_key INTEGER NOT NULL DEFAULT 1 UNIQUE CHECK (singleton_key = 1),
    configured_by_user_id TEXT NOT NULL,
    recipient_email TEXT NOT NULL DEFAULT '', -- retained for compatibility with older databases
    send_at TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
    weekdays TEXT NOT NULL DEFAULT '[1,2,3,4,5]',
    skips TEXT NOT NULL DEFAULT '[]',
    FOREIGN KEY (configured_by_user_id) REFERENCES user_account(id)
);

CREATE TABLE IF NOT EXISTS report_delivery (
    report_date TEXT NOT NULL,
    supervisor_id TEXT NOT NULL,
    attempted_at TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending', 'sent', 'failed')),
    PRIMARY KEY (report_date, supervisor_id)
);

CREATE TABLE IF NOT EXISTS project (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    created_by_user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    archived_at TEXT,
    FOREIGN KEY (created_by_user_id) REFERENCES user_account(id)
);

CREATE TABLE IF NOT EXISTS project_assignment (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    internship_id TEXT NOT NULL,
    project_id TEXT NOT NULL,
    assigned_at TEXT NOT NULL,
    ended_at TEXT,
    FOREIGN KEY (internship_id) REFERENCES internship(id),
    FOREIGN KEY (project_id) REFERENCES project(id)
);

CREATE TABLE IF NOT EXISTS task (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    project_id TEXT NOT NULL,
    created_by_user_id TEXT,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    FOREIGN KEY (project_id) REFERENCES project(id),
    FOREIGN KEY (created_by_user_id) REFERENCES user_account(id)
);

CREATE TABLE IF NOT EXISTS task_assignment (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    internship_id TEXT NOT NULL,
    task_id TEXT NOT NULL,
    assigned_by_user_id TEXT,
    assigned_at TEXT NOT NULL,
    ended_at TEXT,
    intern_note TEXT NOT NULL DEFAULT '',
    FOREIGN KEY (internship_id) REFERENCES internship(id),
    FOREIGN KEY (task_id) REFERENCES task(id),
    FOREIGN KEY (assigned_by_user_id) REFERENCES user_account(id)
);

CREATE TABLE IF NOT EXISTS attendance_session (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    internship_id TEXT NOT NULL,
    checked_in_at TEXT NOT NULL,
    checked_out_at TEXT,
    FOREIGN KEY (internship_id) REFERENCES internship(id),
    CHECK (checked_out_at IS NULL OR checked_out_at > checked_in_at)
);

CREATE TABLE IF NOT EXISTS task_time_entry (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    task_assignment_id TEXT NOT NULL,
    started_at TEXT NOT NULL,
    ended_at TEXT,
    FOREIGN KEY (task_assignment_id) REFERENCES task_assignment(id),
    CHECK (ended_at IS NULL OR ended_at > started_at)
);

CREATE INDEX IF NOT EXISTS idx_internship_intern_id ON internship(intern_id);
CREATE INDEX IF NOT EXISTS idx_report_schedule_configured_by_user_id ON report_schedule(configured_by_user_id);
CREATE INDEX IF NOT EXISTS idx_project_created_by_user_id ON project(created_by_user_id);
CREATE INDEX IF NOT EXISTS idx_project_assignment_internship_id ON project_assignment(internship_id);
CREATE INDEX IF NOT EXISTS idx_project_assignment_project_id ON project_assignment(project_id);
CREATE INDEX IF NOT EXISTS idx_task_project_id ON task(project_id);
CREATE INDEX IF NOT EXISTS idx_task_assignment_internship_id ON task_assignment(internship_id);
CREATE INDEX IF NOT EXISTS idx_task_assignment_task_id ON task_assignment(task_id);
CREATE INDEX IF NOT EXISTS idx_attendance_session_internship_id ON attendance_session(internship_id);
CREATE INDEX IF NOT EXISTS idx_task_time_entry_task_assignment_id ON task_time_entry(task_assignment_id);
CREATE TABLE IF NOT EXISTS attendance_correction_request (
    id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(16)))),
    internship_id TEXT NOT NULL REFERENCES internship(id),
    session_id TEXT,
    original_in TEXT,
    original_out TEXT,
    proposed_in TEXT NOT NULL,
    proposed_out TEXT NOT NULL,
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    reviewed_at TEXT,
    reviewed_by TEXT REFERENCES user_account(id)
);

CREATE TABLE IF NOT EXISTS attendance_rejection (
    request_id TEXT PRIMARY KEY NOT NULL REFERENCES attendance_correction_request(id) ON DELETE CASCADE,
    reason TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 300)
);

CREATE UNIQUE INDEX IF NOT EXISTS one_pending_correction_per_session
ON attendance_correction_request (session_id) WHERE status = 'PENDING' AND session_id IS NOT NULL;
