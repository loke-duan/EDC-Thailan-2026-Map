CREATE TABLE IF NOT EXISTS samples (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  key_hash TEXT NOT NULL UNIQUE,
  point TEXT NOT NULL,
  contributor TEXT NOT NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  accuracy REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS samples_point ON samples(point,contributor);
