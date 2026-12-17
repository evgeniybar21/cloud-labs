DROP TABLE IF EXISTS rentals;
DROP TABLE IF EXISTS bikes;

CREATE TABLE bikes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL,
  kind TEXT NOT NULL,
  frame_cm INTEGER NOT NULL,
  hourly_rate REAL NOT NULL,
  in_service INTEGER NOT NULL,
  last_service TEXT NOT NULL
);

CREATE TABLE rentals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bike_id INTEGER NOT NULL REFERENCES bikes(id),
  started_at TEXT NOT NULL,
  minutes INTEGER NOT NULL,
  amount REAL NOT NULL
);

CREATE INDEX bikes_q1 ON bikes (kind, in_service, hourly_rate);