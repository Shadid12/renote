CREATE TABLE public_links (
  page_id TEXT PRIMARY KEY REFERENCES pages(id) ON DELETE CASCADE,
  digest TEXT UNIQUE NOT NULL,
  created_by TEXT NOT NULL REFERENCES user(id),
  created_at INTEGER NOT NULL
);
