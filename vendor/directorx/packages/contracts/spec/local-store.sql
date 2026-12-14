-- DirectorX local schema reference, format 1. Not a production migration.
-- One project per database. Domain invariants and cloud financial enforcement
-- remain in typed command handlers; these tables alone cannot authorize spend.
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA synchronous = FULL;
PRAGMA busy_timeout = 5000;

CREATE TABLE commands (
  command_id TEXT PRIMARY KEY,
  request_hash TEXT NOT NULL,
  operation TEXT NOT NULL,
  actor TEXT NOT NULL,
  result_json TEXT CHECK(result_json IS NULL OR json_valid(result_json)),
  committed_at TEXT
);

CREATE TABLE events (
  sequence INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id TEXT NOT NULL UNIQUE,
  project_id TEXT NOT NULL,
  branch_id TEXT,
  lane TEXT NOT NULL CHECK(lane IN ('content','control','operational')),
  parent_event_id TEXT REFERENCES events(event_id),
  causal_head TEXT REFERENCES events(event_id),
  command_id TEXT NOT NULL REFERENCES commands(command_id),
  actor TEXT NOT NULL,
  event_type TEXT NOT NULL,
  schema_version INTEGER NOT NULL CHECK(schema_version > 0),
  reducer_version TEXT NOT NULL,
  payload_json TEXT NOT NULL CHECK(json_valid(payload_json)),
  recorded_at TEXT NOT NULL,
  event_hash TEXT NOT NULL,
  CHECK(lane = 'content' OR parent_event_id IS NULL)
);
CREATE INDEX events_parent ON events(parent_event_id);
CREATE INDEX events_command ON events(command_id);
CREATE INDEX events_branch_lane ON events(branch_id, lane, sequence);
CREATE TRIGGER events_no_update BEFORE UPDATE ON events
BEGIN SELECT RAISE(ABORT, 'events are append only'); END;
CREATE TRIGGER events_no_delete BEFORE DELETE ON events
BEGIN SELECT RAISE(ABORT, 'events are append only'); END;
CREATE TRIGGER command_result_immutable BEFORE UPDATE ON commands
WHEN OLD.result_json IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'committed command result is immutable'); END;
CREATE TRIGGER commands_no_delete BEFORE DELETE ON commands
BEGIN SELECT RAISE(ABORT, 'command identities retained'); END;

CREATE TABLE branches (
  branch_id TEXT PRIMARY KEY,
  fork_event_id TEXT NOT NULL REFERENCES events(event_id),
  tip_event_id TEXT NOT NULL REFERENCES events(event_id),
  intent_revision INTEGER NOT NULL CHECK(intent_revision >= 0),
  name TEXT NOT NULL,
  hidden INTEGER NOT NULL DEFAULT 0 CHECK(hidden IN (0,1)),
  last_event_id TEXT NOT NULL REFERENCES events(event_id)
);
CREATE TABLE checkpoints (
  checkpoint_id TEXT PRIMARY KEY,
  branch_id TEXT NOT NULL REFERENCES branches(branch_id),
  event_id TEXT NOT NULL REFERENCES events(event_id),
  label TEXT NOT NULL,
  reason TEXT NOT NULL CHECK(reason IN ('pick','take','render','named')),
  last_event_id TEXT NOT NULL REFERENCES events(event_id)
);
CREATE TABLE device_heads (
  device_id TEXT PRIMARY KEY,
  selected_branch_id TEXT NOT NULL REFERENCES branches(branch_id),
  selected_event_id TEXT NOT NULL REFERENCES events(event_id),
  last_event_id TEXT NOT NULL REFERENCES events(event_id)
);
CREATE TABLE snapshots (
  head_event_id TEXT NOT NULL REFERENCES events(event_id),
  reducer_version TEXT NOT NULL,
  state_json TEXT NOT NULL CHECK(json_valid(state_json)),
  state_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY(head_event_id, reducer_version)
);

CREATE TABLE assets (
  asset_hash TEXT PRIMARY KEY,
  byte_count INTEGER NOT NULL CHECK(byte_count >= 0),
  mime_type TEXT NOT NULL,
  duration_us INTEGER CHECK(duration_us IS NULL OR duration_us >= 0),
  metadata_json TEXT NOT NULL CHECK(json_valid(metadata_json)),
  registered_event_id TEXT NOT NULL REFERENCES events(event_id)
);
CREATE TRIGGER assets_no_update BEFORE UPDATE ON assets
BEGIN SELECT RAISE(ABORT, 'asset identity metadata immutable'); END;
CREATE TRIGGER assets_no_delete BEFORE DELETE ON assets
BEGIN SELECT RAISE(ABORT, 'retain asset provenance after purge'); END;
CREATE TABLE asset_locations (
  asset_hash TEXT PRIMARY KEY REFERENCES assets(asset_hash),
  relative_path TEXT NOT NULL CHECK(relative_path NOT LIKE '/%' AND instr(relative_path,'..')=0),
  available INTEGER NOT NULL CHECK(available IN (0,1)),
  last_verified_at TEXT,
  last_event_id TEXT NOT NULL REFERENCES events(event_id)
);

CREATE TABLE runs (
  run_id TEXT PRIMARY KEY,
  branch_id TEXT NOT NULL REFERENCES branches(branch_id),
  origin_head TEXT NOT NULL REFERENCES events(event_id),
  intent_revision INTEGER NOT NULL CHECK(intent_revision >= 0),
  plan_fingerprint TEXT NOT NULL,
  quote_id TEXT NOT NULL,
  request_key TEXT NOT NULL UNIQUE,
  state TEXT NOT NULL CHECK(state IN ('intent','reserved','queued','running','validating','reconciling','cancel_requested','succeeded','failed','cancelled')),
  gateway_run_id TEXT UNIQUE,
  last_event_id TEXT NOT NULL REFERENCES events(event_id)
);
CREATE TABLE jobs (
  job_id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES runs(run_id),
  node_id TEXT NOT NULL,
  input_hash TEXT NOT NULL,
  execution_fingerprint TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('queued','submitting','accepted','running','succeeded','failed','uncertain','cancelled')),
  output_asset_hash TEXT REFERENCES assets(asset_hash),
  last_event_id TEXT NOT NULL REFERENCES events(event_id)
);
CREATE INDEX jobs_input ON jobs(input_hash, state);
CREATE TABLE attempts (
  attempt_id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(job_id),
  provider TEXT NOT NULL,
  provider_request_id TEXT,
  attempt_number INTEGER NOT NULL CHECK(attempt_number >= 1),
  status_json TEXT NOT NULL CHECK(json_valid(status_json)),
  last_event_id TEXT NOT NULL REFERENCES events(event_id),
  UNIQUE(provider, provider_request_id),
  UNIQUE(job_id, attempt_number)
);
CREATE TABLE receipts (
  provider TEXT NOT NULL,
  receipt_id TEXT NOT NULL,
  job_id TEXT NOT NULL REFERENCES jobs(job_id),
  payload_json TEXT NOT NULL CHECK(json_valid(payload_json)),
  recorded_event_id TEXT NOT NULL REFERENCES events(event_id),
  PRIMARY KEY(provider, receipt_id)
);
CREATE TRIGGER receipts_no_update BEFORE UPDATE ON receipts
BEGIN SELECT RAISE(ABORT, 'receipts are immutable'); END;
CREATE TRIGGER receipts_no_delete BEFORE DELETE ON receipts
BEGIN SELECT RAISE(ABORT, 'receipts are immutable'); END;

-- A local mirror of server ledger facts, never the authority for admission.
CREATE TABLE ledger_entries (
  entry_id TEXT PRIMARY KEY,
  server_entry_id TEXT NOT NULL UNIQUE,
  run_id TEXT NOT NULL REFERENCES runs(run_id),
  kind TEXT NOT NULL CHECK(kind IN ('hold','release','charge','refund','provider_cost')),
  currency TEXT NOT NULL CHECK(currency = 'CNY'),
  amount_micros INTEGER NOT NULL CHECK(typeof(amount_micros) = 'integer' AND amount_micros >= 0 AND amount_micros <= 9000000000000),
  recorded_event_id TEXT NOT NULL REFERENCES events(event_id)
);
CREATE TRIGGER ledger_no_update BEFORE UPDATE ON ledger_entries
BEGIN SELECT RAISE(ABORT, 'ledger entries are immutable'); END;
CREATE TRIGGER ledger_no_delete BEFORE DELETE ON ledger_entries
BEGIN SELECT RAISE(ABORT, 'ledger entries are immutable'); END;
CREATE TABLE outbox (
  outbox_id TEXT PRIMARY KEY,
  caused_by_event_id TEXT NOT NULL REFERENCES events(event_id),
  request_key TEXT NOT NULL UNIQUE,
  destination TEXT NOT NULL CHECK(destination IN ('gateway','sync','metrics','training','publish')),
  payload_json TEXT NOT NULL CHECK(json_valid(payload_json)),
  state TEXT NOT NULL CHECK(state IN ('pending','leased','reconciling','delivered','cancelled')),
  lease_owner TEXT,
  lease_until TEXT,
  delivery_attempts INTEGER NOT NULL DEFAULT 0 CHECK(delivery_attempts >= 0)
);
CREATE INDEX outbox_pending ON outbox(state, lease_until);
CREATE TABLE export_intents (
  export_id TEXT PRIMARY KEY,
  source_head TEXT NOT NULL REFERENCES events(event_id),
  destination_grant_id TEXT NOT NULL,
  intent_manifest_hash TEXT NOT NULL,
  output_hash TEXT,
  manifest_hash TEXT,
  state TEXT NOT NULL CHECK(state IN ('pending','rendered','publishing','published','failed')),
  last_event_id TEXT NOT NULL REFERENCES events(event_id)
);

-- Foreign-key/append-only guards are demonstrable here. Branch ancestry,
-- checkpoint transaction boundaries, actor permissions, payload schemas,
-- file grants and financial reservations require the documented handlers.
