-- ترياق — مخطط PostgreSQL (يُطبق تلقائيًا عند إقلاع الخادم، آمن للتكرار)
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS facilities (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL,
  type        TEXT NOT NULL DEFAULT 'مستشفى عام',
  city        TEXT NOT NULL,              -- slug مثل cairo
  city_name   TEXT NOT NULL,              -- الاسم المعروض مثل القاهرة
  district    TEXT NOT NULL DEFAULT '',
  phone       TEXT NOT NULL,
  address     TEXT NOT NULL DEFAULT '',
  lat         DOUBLE PRECISION,
  lng         DOUBLE PRECISION,
  open24      BOOLEAN NOT NULL DEFAULT TRUE,
  verified    BOOLEAN NOT NULL DEFAULT FALSE,
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','suspended')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS facility_users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  facility_id   UUID NOT NULL REFERENCES facilities(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'owner' CHECK (role IN ('owner','admin','staff')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS inventory (
  facility_id  UUID NOT NULL REFERENCES facilities(id) ON DELETE CASCADE,
  case_id      TEXT NOT NULL,
  doses        INTEGER NOT NULL DEFAULT 0 CHECK (doses >= 0),
  batch        TEXT NOT NULL DEFAULT '',
  expiry_date  DATE,
  confirmed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (facility_id, case_id)
);

CREATE TABLE IF NOT EXISTS bookings (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ref          TEXT NOT NULL UNIQUE,
  facility_id  UUID NOT NULL REFERENCES facilities(id) ON DELETE CASCADE,
  case_id      TEXT NOT NULL,
  patient_name TEXT NOT NULL DEFAULT '',
  phone        TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'held' CHECK (status IN ('held','cancelled','expired','fulfilled')),
  expires_at   TIMESTAMPTZ NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at  TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS bookings_expiry_idx ON bookings (status, expires_at);
CREATE INDEX IF NOT EXISTS bookings_facility_idx ON bookings (facility_id, created_at DESC);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    UUID NOT NULL REFERENCES facility_users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS facility_reports (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  facility_id UUID NOT NULL REFERENCES facilities(id) ON DELETE CASCADE,
  case_id     TEXT NOT NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('shortage','expiry')),
  note        TEXT NOT NULL DEFAULT '',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS reports_recent_idx ON facility_reports (created_at DESC);
