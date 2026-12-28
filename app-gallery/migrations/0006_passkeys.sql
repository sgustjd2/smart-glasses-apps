-- GitHub 대신 패스키로 가입한다. users.login은 닉네임이 되고, GitHub는 앱을 올릴 때만 연결한다.
-- 예전 코드도 돌도록 더하기만 한다.
ALTER TABLE users ADD COLUMN github_id INTEGER;
ALTER TABLE users ADD COLUMN github_login TEXT;
UPDATE users SET github_id = id, github_login = login;
-- 아이디를 넘겨주고 비었던 계정에도 닉네임을 준다.
UPDATE users SET login = '회원' || id WHERE login = '';
CREATE UNIQUE INDEX users_github ON users (github_id) WHERE github_id IS NOT NULL;
CREATE UNIQUE INDEX users_name ON users (login COLLATE NOCASE) WHERE login <> '';

ALTER TABLE bans ADD COLUMN github_id INTEGER;
UPDATE bans SET github_id = user_id WHERE user_id > 0;

CREATE TABLE passkeys (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  public_key TEXT NOT NULL,
  alg INTEGER NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX passkeys_user ON passkeys (user_id);

-- 한 번만 쓰는 값. name이 있으면 새 계정을 만드는 요청이다.
CREATE TABLE challenges (
  challenge TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  user_id INTEGER,
  name TEXT,
  expires_at INTEGER NOT NULL
);
