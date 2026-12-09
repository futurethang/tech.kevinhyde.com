-- Manager career: points, front-office upgrades and place on the pennant
-- chase ladder, kept as one JSON document per user (see services/career.ts).
ALTER TABLE users ADD COLUMN IF NOT EXISTS career JSONB;
