CREATE TABLE IF NOT EXISTS email_delivery_health (
  singleton INTEGER PRIMARY KEY CHECK(singleton=1),
  observed_at INTEGER NOT NULL,
  http_status INTEGER NOT NULL,
  result_kind TEXT NOT NULL
);
