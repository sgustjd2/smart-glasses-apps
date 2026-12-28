-- 회원 관리, 신고, 관리 기록. 예전 코드도 돌도록 더하기만 한다.
ALTER TABLE users ADD COLUMN joined_at INTEGER;
ALTER TABLE users ADD COLUMN seen_at INTEGER;
ALTER TABLE published ADD COLUMN updated_at INTEGER;

-- users를 참조하지 않는다. 계정을 지우고 다시 들어와도 정지가 남아야 한다.
CREATE TABLE bans (
  user_id INTEGER PRIMARY KEY,
  login TEXT NOT NULL,
  reason TEXT NOT NULL,
  at INTEGER NOT NULL
);

CREATE TABLE reports (
  app_id TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'dismissed')),
  PRIMARY KEY (app_id, user_id)
);

CREATE TABLE log (
  id INTEGER PRIMARY KEY,
  at INTEGER NOT NULL,
  action TEXT NOT NULL,
  target TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT ''
);
