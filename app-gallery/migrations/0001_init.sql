CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  login TEXT NOT NULL
);

CREATE TABLE sessions (
  hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

CREATE TABLE favorites (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  app_id TEXT NOT NULL,
  PRIMARY KEY (user_id, app_id)
);

CREATE TABLE downloads (
  visitor TEXT NOT NULL,
  app_id TEXT NOT NULL,
  PRIMARY KEY (visitor, app_id)
);

-- 볼 때마다 모두 세지 않도록 합계를 따로 둔다. 아래 트리거만 고친다.
CREATE TABLE counts (
  app_id TEXT PRIMARY KEY,
  favorites INTEGER NOT NULL DEFAULT 0,
  downloads INTEGER NOT NULL DEFAULT 0
);

CREATE TRIGGER favorite_added AFTER INSERT ON favorites BEGIN
  INSERT INTO counts (app_id) SELECT NEW.app_id WHERE NOT EXISTS (SELECT 1 FROM counts WHERE app_id = NEW.app_id);
  UPDATE counts SET favorites = favorites + 1 WHERE app_id = NEW.app_id;
END;

CREATE TRIGGER favorite_removed AFTER DELETE ON favorites BEGIN
  UPDATE counts SET favorites = favorites - 1 WHERE app_id = OLD.app_id;
END;

CREATE TRIGGER download_added AFTER INSERT ON downloads BEGIN
  INSERT INTO counts (app_id) SELECT NEW.app_id WHERE NOT EXISTS (SELECT 1 FROM counts WHERE app_id = NEW.app_id);
  UPDATE counts SET downloads = downloads + 1 WHERE app_id = NEW.app_id;
END;
