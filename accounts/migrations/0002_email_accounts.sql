-- Preserve deployed OAuth accounts, sessions and progress while extending providers.
ALTER TABLE accounts RENAME TO accounts_before_email;
ALTER TABLE sessions RENAME TO sessions_before_email;
ALTER TABLE progress RENAME TO progress_before_email;
CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL CHECK(provider IN ('google','github','email')),
  subject TEXT NOT NULL,
  display_name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE(provider,subject)
);
INSERT INTO accounts SELECT * FROM accounts_before_email;
CREATE TABLE sessions (
  session_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
INSERT INTO sessions SELECT * FROM sessions_before_email;
CREATE TABLE progress (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  incident_id TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  completed_at INTEGER,
  touched_at INTEGER NOT NULL,
  PRIMARY KEY(account_id,incident_id)
);
INSERT INTO progress SELECT * FROM progress_before_email;
DROP TABLE sessions_before_email;
DROP TABLE progress_before_email;
DROP TABLE accounts_before_email;
CREATE INDEX session_expiry ON sessions(expires_at);
CREATE INDEX session_account ON sessions(account_id);
CREATE TABLE email_identities (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  username TEXT NOT NULL UNIQUE
);
CREATE TABLE email_flows (
  token_hash TEXT PRIMARY KEY,
  browser_hash TEXT NOT NULL,
  email TEXT NOT NULL,
  username TEXT,
  account_id TEXT REFERENCES accounts(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  CHECK((username IS NULL) <> (account_id IS NULL))
);
CREATE INDEX email_flows_expiry ON email_flows(expires_at);
CREATE INDEX email_flows_account ON email_flows(account_id);
CREATE TABLE email_buckets (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX email_buckets_expiry ON email_buckets(expires_at);
