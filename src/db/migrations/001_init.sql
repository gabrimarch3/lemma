-- Account dei maghi: niente registrazione, li crea l'amministratore.
CREATE TABLE accounts (
  id            text PRIMARY KEY,
  username      text NOT NULL UNIQUE,
  name          text NOT NULL DEFAULT '',
  notes         text NOT NULL DEFAULT '',
  password_hash text NOT NULL,
  must_change   boolean NOT NULL DEFAULT true,
  max_devices   integer NOT NULL DEFAULT 1 CHECK (max_devices BETWEEN 1 AND 20),
  disabled      boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- Dispositivi attivati (un browser = un segreto nel cookie lmd). Il numero è limitato da max_devices.
CREATE TABLE devices (
  id           text PRIMARY KEY,
  account_id   text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  user_agent   text NOT NULL DEFAULT '',
  added_at     timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX devices_account_id_idx ON devices (account_id);

-- Segreti generati dall'app (firma dei cookie, chiavi VAPID): sopravvivono a rebuild e nuovi deploy.
CREATE TABLE app_secrets (
  key        text PRIMARY KEY,
  value      text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
