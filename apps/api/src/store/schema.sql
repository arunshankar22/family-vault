-- FamilyVault prototype schema. Every vault payload column is ciphertext (JSON of base64url strings).
CREATE TABLE IF NOT EXISTS users (
  id            uuid PRIMARY KEY,
  auth_subject  text NOT NULL UNIQUE,
  keys          jsonb,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS vaults (
  id              uuid PRIMARY KEY,
  owner_id        uuid NOT NULL REFERENCES users(id),
  encrypted_name  jsonb NOT NULL,
  created_at      timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS vaults_owner_idx ON vaults(owner_id);

CREATE TABLE IF NOT EXISTS key_grants (
  vault_id           uuid NOT NULL REFERENCES vaults(id) ON DELETE CASCADE,
  layer              smallint NOT NULL CHECK (layer IN (1, 2, 3)),
  recipient_user_id  uuid NOT NULL REFERENCES users(id),
  wrapped_key        text NOT NULL,
  PRIMARY KEY (vault_id, recipient_user_id, layer)
);

CREATE TABLE IF NOT EXISTS items (
  vault_id    uuid NOT NULL REFERENCES vaults(id) ON DELETE CASCADE,
  id          uuid NOT NULL,
  layer       smallint NOT NULL CHECK (layer IN (1, 2, 3)),
  item        jsonb NOT NULL,
  file_ids    uuid[] NOT NULL DEFAULT '{}',
  updated_at  timestamptz NOT NULL,
  PRIMARY KEY (vault_id, id)
);

CREATE TABLE IF NOT EXISTS files (
  vault_id    uuid NOT NULL REFERENCES vaults(id) ON DELETE CASCADE,
  id          uuid NOT NULL,
  layer       smallint NOT NULL CHECK (layer IN (1, 2, 3)),
  size_bytes  integer NOT NULL,
  created_at  timestamptz NOT NULL,
  PRIMARY KEY (vault_id, id)
);

CREATE TABLE IF NOT EXISTS nominees (
  id                 uuid PRIMARY KEY,
  vault_id           uuid NOT NULL REFERENCES vaults(id) ON DELETE CASCADE,
  status             text NOT NULL CHECK (status IN ('invited', 'accepted', 'ready')),
  layers             smallint[] NOT NULL,
  encrypted_label    jsonb NOT NULL,
  invite_code_hash   text NOT NULL UNIQUE,
  invite_expires_at  timestamptz NOT NULL,
  user_id            uuid REFERENCES users(id),
  created_at         timestamptz NOT NULL,
  UNIQUE (vault_id, user_id)
);
CREATE INDEX IF NOT EXISTS nominees_user_idx ON nominees(user_id);

CREATE TABLE IF NOT EXISTS emergency_requests (
  id              uuid PRIMARY KEY,
  vault_id        uuid NOT NULL REFERENCES vaults(id) ON DELETE CASCADE,
  nominee_id      uuid NOT NULL REFERENCES nominees(id) ON DELETE CASCADE,
  reason          text NOT NULL CHECK (reason IN ('death', 'hospital', 'incapacity', 'other')),
  proof_file_id   uuid,
  verification    text NOT NULL CHECK (verification IN ('pending', 'verified', 'rejected')),
  verified_at     timestamptz,
  created_at      timestamptz NOT NULL,
  wait_until      timestamptz NOT NULL,
  cancelled_at    timestamptz
);
CREATE INDEX IF NOT EXISTS emergency_vault_idx ON emergency_requests(vault_id);
CREATE INDEX IF NOT EXISTS emergency_verification_idx ON emergency_requests(verification);

CREATE TABLE IF NOT EXISTS item_shares (
  vault_id           uuid NOT NULL,
  item_id            uuid NOT NULL,
  recipient_user_id  uuid NOT NULL REFERENCES users(id),
  wrapped_item_key   text NOT NULL,
  file_keys          jsonb NOT NULL DEFAULT '[]',
  created_at         timestamptz NOT NULL,
  PRIMARY KEY (vault_id, item_id, recipient_user_id),
  FOREIGN KEY (vault_id, item_id) REFERENCES items(vault_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS item_shares_recipient_idx ON item_shares(recipient_user_id);

CREATE TABLE IF NOT EXISTS links (
  id               uuid PRIMARY KEY,
  vault_id         uuid NOT NULL REFERENCES vaults(id) ON DELETE CASCADE,
  item_id          uuid NOT NULL,
  encrypted_label  jsonb NOT NULL,
  package          jsonb,
  created_at       timestamptz NOT NULL,
  expires_at       timestamptz NOT NULL,
  revoked_at       timestamptz,
  open_count       integer NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS links_vault_idx ON links(vault_id);

CREATE TABLE IF NOT EXISTS proofs (
  id          uuid PRIMARY KEY,
  vault_id    uuid NOT NULL REFERENCES vaults(id) ON DELETE CASCADE,
  nominee_id  uuid NOT NULL REFERENCES nominees(id) ON DELETE CASCADE,
  sealed_key  text NOT NULL,
  content     jsonb NOT NULL,
  created_at  timestamptz NOT NULL
);

-- Inactivity check-in (added 2026-12). Safe to run on every start.
ALTER TABLE nominees ADD COLUMN IF NOT EXISTS wait_hours double precision;
ALTER TABLE emergency_requests DROP CONSTRAINT IF EXISTS emergency_requests_reason_check;
ALTER TABLE emergency_requests ADD CONSTRAINT emergency_requests_reason_check
  CHECK (reason IN ('death', 'hospital', 'incapacity', 'other', 'inactivity'));

CREATE TABLE IF NOT EXISTS check_ins (
  vault_id          uuid PRIMARY KEY REFERENCES vaults(id) ON DELETE CASCADE,
  enabled           boolean NOT NULL,
  interval_hours    double precision NOT NULL,
  grace_hours       double precision NOT NULL,
  last_check_in_at  timestamptz NOT NULL,
  reminded_at       timestamptz,
  triggered_at      timestamptz
);
CREATE INDEX IF NOT EXISTS check_ins_enabled_idx ON check_ins(enabled) WHERE enabled;

-- Push tokens (Expo), so nominees can be alerted without opening the app. No vault content is ever sent.
CREATE TABLE IF NOT EXISTS push_tokens (
  token       text PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS push_tokens_user_idx ON push_tokens(user_id);

-- Encrypted files when BLOB_STORE=postgres (and files saved before switching to a bucket).
CREATE TABLE IF NOT EXISTS blobs (
  vault_id uuid NOT NULL REFERENCES vaults(id) ON DELETE CASCADE,
  id uuid NOT NULL,
  body jsonb NOT NULL,
  PRIMARY KEY (vault_id, id)
);

-- Sign in with Google, Apple or Microsoft: our own refresh tokens (only a hash is stored).
CREATE TABLE IF NOT EXISTS refresh_tokens (
  hash        text PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject     text NOT NULL,
  expires_at  timestamptz NOT NULL,
  created_at  timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS refresh_tokens_user_idx ON refresh_tokens(user_id);

-- Child vaults kept by a guardian, and their handover to the child at 18.
ALTER TABLE vaults ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'own' CHECK (kind IN ('own', 'child'));
CREATE TABLE IF NOT EXISTS handovers (
  id                 uuid PRIMARY KEY,
  vault_id           uuid NOT NULL REFERENCES vaults(id) ON DELETE CASCADE,
  guardian_id        uuid NOT NULL REFERENCES users(id),
  status             text NOT NULL CHECK (status IN ('invited', 'accepted', 'completed', 'cancelled')),
  invite_code_hash   text NOT NULL UNIQUE,
  invite_expires_at  timestamptz NOT NULL,
  child_user_id      uuid REFERENCES users(id),
  created_at         timestamptz NOT NULL,
  completed_at       timestamptz
);
CREATE INDEX IF NOT EXISTS handovers_vault_idx ON handovers(vault_id);
CREATE INDEX IF NOT EXISTS handovers_child_idx ON handovers(child_user_id);

-- Extra sign-ins linked to one account (for example Google added to an Apple account).
CREATE TABLE IF NOT EXISTS linked_sign_ins (
  subject     text PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS linked_sign_ins_user_idx ON linked_sign_ins(user_id);

-- Tester feedback and app crash reports (text the tester wrote, or an error and where it happened).
CREATE TABLE IF NOT EXISTS feedback (
  id          uuid PRIMARY KEY,
  user_id     uuid REFERENCES users(id) ON DELETE SET NULL,
  kind        text NOT NULL,
  message     text NOT NULL,
  screen      text,
  detail      text,
  app         jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at  timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS feedback_created_idx ON feedback(created_at DESC);
CREATE INDEX IF NOT EXISTS feedback_user_idx ON feedback(user_id, created_at);
-- Closing the loop (added 2026-12): the team's status and short note, which the tester sees in the app,
-- and the tester's one reply under that note.
ALTER TABLE feedback ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'received'
  CHECK (status IN ('received', 'planned', 'shipped', 'not_now'));
ALTER TABLE feedback ADD COLUMN IF NOT EXISTS team_note text;
ALTER TABLE feedback ADD COLUMN IF NOT EXISTS status_at timestamptz;
ALTER TABLE feedback ADD COLUMN IF NOT EXISTS tester_reply text;
ALTER TABLE feedback ADD COLUMN IF NOT EXISTS tester_reply_at timestamptz;
-- Screenshots or photos a tester attached (added 2026-12). Not vault content and not encrypted:
-- metadata is removed on the phone and again on the server before they are stored.
ALTER TABLE feedback ADD COLUMN IF NOT EXISTS picture_count integer NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS feedback_pictures (
  feedback_id uuid NOT NULL REFERENCES feedback(id) ON DELETE CASCADE,
  n           integer NOT NULL CHECK (n >= 0 AND n < 3),
  type        text NOT NULL CHECK (type IN ('image/jpeg', 'image/png')),
  data        bytea NOT NULL,
  PRIMARY KEY (feedback_id, n)
);

-- Staff Activity page (added 2026-12): installs, sign-ins and screens visited.
-- Only route patterns (for example item/[id]), sign-in methods and times; never vault contents.
-- Rows older than ACTIVITY_RETENTION_DAYS (default 90) are removed by the server.
CREATE TABLE IF NOT EXISTS app_installs (
  install_id  text PRIMARY KEY,
  user_id     uuid REFERENCES users(id) ON DELETE SET NULL,
  platform    text,
  os          text,
  version     text,
  display_name text,
  first_seen  timestamptz NOT NULL,
  last_seen   timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS activity_events (
  id          bigserial PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  install_id  text,
  kind        text NOT NULL CHECK (kind IN ('app_open', 'sign_in', 'screen')),
  name        text,
  platform    text,
  at          timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS activity_events_at_idx ON activity_events(at);
CREATE INDEX IF NOT EXISTS activity_events_user_idx ON activity_events(user_id, at DESC);

-- App-wide settings chosen by staff, for example the look the app starts with (added 2026-12).
CREATE TABLE IF NOT EXISTS app_settings (
  key         text PRIMARY KEY,
  value       text NOT NULL,
  updated_at  timestamptz NOT NULL
);
