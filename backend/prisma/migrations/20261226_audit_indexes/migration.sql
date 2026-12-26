-- Audit Performance & Integrity Indexes (Idempotent)
-- Safe to run on production PostgreSQL (uses IF NOT EXISTS).
-- Tip: Run via `psql "$DIRECT_URL" -f backend/prisma/migrations/20261226_audit_indexes/migration.sql`
-- or `npx prisma db execute --file backend/prisma/migrations/20261226_audit_indexes/migration.sql --schema backend/prisma/schema.prisma`.

CREATE INDEX IF NOT EXISTS "idx_call_logs_caller_started"
  ON "call_logs" ("caller_id", "started_at" DESC);

CREATE INDEX IF NOT EXISTS "idx_call_logs_receiver_started"
  ON "call_logs" ("receiver_id", "started_at" DESC);

CREATE INDEX IF NOT EXISTS "idx_games_player_a_id"
  ON "games" ("player_a_id");

CREATE INDEX IF NOT EXISTS "idx_games_player_b_id"
  ON "games" ("player_b_id");

CREATE INDEX IF NOT EXISTS "idx_reports_reported_status_created"
  ON "reports" ("reported_id", "status", "created_at" DESC);

CREATE INDEX IF NOT EXISTS "idx_transactions_status_created"
  ON "transactions" ("status", "created_at" DESC);

CREATE INDEX IF NOT EXISTS "idx_transactions_created_at"
  ON "transactions" ("created_at" DESC);

CREATE INDEX IF NOT EXISTS "idx_users_is_premium"
  ON "users" ("is_premium");

CREATE INDEX IF NOT EXISTS "idx_verification_requests_status_created"
  ON "verification_requests" ("status", "created_at" DESC);

CREATE INDEX IF NOT EXISTS "idx_lounge_messages_sender_id"
  ON "lounge_messages" ("sender_id");
