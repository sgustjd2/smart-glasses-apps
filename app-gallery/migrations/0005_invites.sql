-- 처음부터 있던 앱의 비공개 베타 초대 요청. 이메일은 처리하면 비운다.
CREATE TABLE invites (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  app_id TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'sent', 'returned')),
  UNIQUE (app_id, user_id)
);
