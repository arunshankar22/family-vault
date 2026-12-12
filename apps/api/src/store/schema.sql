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
