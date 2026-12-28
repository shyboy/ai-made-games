CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  game INTEGER NOT NULL CHECK (game >= 0),
  owner TEXT NOT NULL,
  stars INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
  note TEXT NOT NULL CHECK (length(note) <= 180),
  device TEXT NOT NULL CHECK (device IN ('','手机','电脑','平板')),
  created INTEGER NOT NULL,
  network TEXT,
  updated INTEGER NOT NULL,
  hidden INTEGER NOT NULL DEFAULT 0,
  UNIQUE(game, owner)
);
CREATE INDEX IF NOT EXISTS network_time ON reviews(network,created);
CREATE INDEX IF NOT EXISTS clear_expired ON reviews(created) WHERE network IS NOT NULL;
CREATE INDEX IF NOT EXISTS reviews_latest ON reviews(game, hidden, updated DESC, id DESC);
