-- Reservations are charged before outbound calls and reconciled with reported usage.
-- An interrupted or unmetered request keeps its conservative charge (fail closed).
CREATE TABLE agent_usage (
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  tokens INTEGER NOT NULL DEFAULT 0 CHECK(tokens >= 0),
  PRIMARY KEY(user_id, day)
);
