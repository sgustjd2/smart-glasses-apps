-- 그림은 base64 글자로 둔다. D1은 BLOB을 숫자 배열로 돌려줘서 느리다.
CREATE TABLE submissions (
  app_id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- 보낼 때의 GitHub 아이디. 지금 아이디와 다르면 링크가 남의 것일 수 있어 공개하지 않는다.
  login TEXT NOT NULL,
  rev TEXT NOT NULL,
  data TEXT NOT NULL,
  glasses TEXT NOT NULL,
  phone TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'rejected')),
  reason TEXT NOT NULL DEFAULT ''
);
CREATE INDEX submissions_user ON submissions (user_id);

CREATE TABLE published (
  app_id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- 보낼 때의 GitHub 아이디. 지금 아이디와 다르면 링크가 남의 것일 수 있어 공개하지 않는다.
  login TEXT NOT NULL,
  rev TEXT NOT NULL,
  data TEXT NOT NULL,
  glasses TEXT NOT NULL,
  phone TEXT
);
CREATE INDEX published_user ON published (user_id);
