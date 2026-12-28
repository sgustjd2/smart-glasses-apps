-- 앱 리뷰와 스토어에 보내는 의견. 예전 코드도 돌도록 더하기만 한다.
CREATE TABLE ratings (
  id INTEGER PRIMARY KEY,
  app_id TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  stars INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
  body TEXT NOT NULL DEFAULT '',
  at INTEGER NOT NULL,
  UNIQUE (app_id, user_id)
);

CREATE TABLE feedback (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  body TEXT NOT NULL,
  at INTEGER NOT NULL,
  reply TEXT NOT NULL DEFAULT '',
  replied_at INTEGER
);
