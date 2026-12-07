/**
 * The project database, format 1: the contract's local store
 * (same tables, columns and append-only guards), with the MVP's additions marked `-- mvp:`. One project
 * per database. Domain invariants and money stay in the typed handlers; these guards make the log and
 * the receipts tamper-evident, they do not authorize anything.
 */
export const FORMAT_VERSION = 1;

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS commands (
  command_id TEXT PRIMARY KEY,
  request_hash TEXT NOT NULL,
  operation TEXT NOT NULL,
  actor TEXT NOT NULL,
  result_json TEXT CHECK(result_json IS NULL OR json_valid(result_json)),
  committed_at TEXT
);

CREATE TABLE IF NOT EXISTS events (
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
CREATE INDEX IF NOT EXISTS events_parent ON events(parent_event_id);
CREATE INDEX IF NOT EXISTS events_command ON events(command_id);
CREATE INDEX IF NOT EXISTS events_branch_lane ON events(branch_id, lane, sequence);
CREATE TRIGGER IF NOT EXISTS events_no_update BEFORE UPDATE ON events
BEGIN SELECT RAISE(ABORT, 'events are append only'); END;
CREATE TRIGGER IF NOT EXISTS events_no_delete BEFORE DELETE ON events
BEGIN SELECT RAISE(ABORT, 'events are append only'); END;
CREATE TRIGGER IF NOT EXISTS command_result_immutable BEFORE UPDATE ON commands
WHEN OLD.result_json IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'committed command result is immutable'); END;
CREATE TRIGGER IF NOT EXISTS commands_no_delete BEFORE DELETE ON commands
BEGIN SELECT RAISE(ABORT, 'command identities retained'); END;

CREATE TABLE IF NOT EXISTS branches (
  branch_id TEXT PRIMARY KEY,
  fork_event_id TEXT NOT NULL REFERENCES events(event_id),
  tip_event_id TEXT NOT NULL REFERENCES events(event_id),
  intent_revision INTEGER NOT NULL CHECK(intent_revision >= 0),
  name TEXT NOT NULL,
  hidden INTEGER NOT NULL DEFAULT 0 CHECK(hidden IN (0,1)),
  last_event_id TEXT NOT NULL REFERENCES events(event_id)
);
-- mvp: reason 'command' marks the boundary after every content command, for undo and redo.
CREATE TABLE IF NOT EXISTS checkpoints (
  checkpoint_id TEXT PRIMARY KEY,
  branch_id TEXT NOT NULL REFERENCES branches(branch_id),
  event_id TEXT NOT NULL REFERENCES events(event_id),
  label TEXT NOT NULL,
  reason TEXT NOT NULL CHECK(reason IN ('pick','take','render','named','command')),
  last_event_id TEXT NOT NULL REFERENCES events(event_id),
  created_at TEXT NOT NULL -- mvp
);
CREATE INDEX IF NOT EXISTS checkpoints_event ON checkpoints(event_id);
CREATE TABLE IF NOT EXISTS device_heads (
  device_id TEXT PRIMARY KEY,
  selected_branch_id TEXT NOT NULL REFERENCES branches(branch_id),
  selected_event_id TEXT NOT NULL REFERENCES events(event_id),
  last_event_id TEXT NOT NULL REFERENCES events(event_id)
);
CREATE TABLE IF NOT EXISTS snapshots (
  head_event_id TEXT NOT NULL REFERENCES events(event_id),
  reducer_version TEXT NOT NULL,
  state_json TEXT NOT NULL CHECK(json_valid(state_json)),
  state_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY(head_event_id, reducer_version)
);

CREATE TABLE IF NOT EXISTS assets (
  asset_hash TEXT PRIMARY KEY,
  byte_count INTEGER NOT NULL CHECK(byte_count >= 0),
  mime_type TEXT NOT NULL,
  duration_us INTEGER CHECK(duration_us IS NULL OR duration_us >= 0),
  metadata_json TEXT NOT NULL CHECK(json_valid(metadata_json)),
  registered_event_id TEXT NOT NULL REFERENCES events(event_id)
);
CREATE TRIGGER IF NOT EXISTS assets_no_update BEFORE UPDATE ON assets
BEGIN SELECT RAISE(ABORT, 'asset identity metadata immutable'); END;
CREATE TRIGGER IF NOT EXISTS assets_no_delete BEFORE DELETE ON assets
BEGIN SELECT RAISE(ABORT, 'retain asset provenance after purge'); END;
CREATE TABLE IF NOT EXISTS asset_locations (
  asset_hash TEXT PRIMARY KEY REFERENCES assets(asset_hash),
  relative_path TEXT NOT NULL CHECK(relative_path NOT LIKE '/%' AND instr(relative_path,'..')=0),
  available INTEGER NOT NULL CHECK(available IN (0,1)),
  last_verified_at TEXT,
  last_event_id TEXT NOT NULL REFERENCES events(event_id)
);
-- mvp: a provider URL the bytes are still reachable at (Seedance outputs, 24 h), for chaining clips.
CREATE TABLE IF NOT EXISTS asset_remotes (
  asset_hash TEXT PRIMARY KEY REFERENCES assets(asset_hash),
  url TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS runs (
  run_id TEXT PRIMARY KEY,
  branch_id TEXT NOT NULL REFERENCES branches(branch_id),
  origin_head TEXT NOT NULL REFERENCES events(event_id),
  intent_revision INTEGER NOT NULL CHECK(intent_revision >= 0),
  plan_fingerprint TEXT NOT NULL,
  quote_id TEXT NOT NULL,
  request_key TEXT NOT NULL UNIQUE,
  state TEXT NOT NULL CHECK(state IN ('intent','reserved','queued','running','validating','reconciling','cancel_requested','succeeded','failed','cancelled')),
  gateway_run_id TEXT UNIQUE,
  last_event_id TEXT NOT NULL REFERENCES events(event_id),
  scope_json TEXT NOT NULL, -- mvp
  estimate_micros INTEGER NOT NULL, -- mvp
  maximum_micros INTEGER NOT NULL, -- mvp
  billed_micros INTEGER NOT NULL DEFAULT 0, -- mvp
  provider_micros INTEGER NOT NULL DEFAULT 0, -- mvp
  requested_by TEXT NOT NULL, -- mvp
  created_at TEXT NOT NULL, -- mvp
  updated_at TEXT NOT NULL -- mvp
);
-- Provenance crosses the person approval boundary without putting agent-only fields into the public Run contract.
CREATE TABLE IF NOT EXISTS run_provenance (
  run_id TEXT PRIMARY KEY REFERENCES runs(run_id),
  turn_id TEXT,
  work_item_id TEXT,
  CHECK(turn_id IS NOT NULL OR work_item_id IS NOT NULL)
);
CREATE TABLE IF NOT EXISTS jobs (
  job_id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES runs(run_id),
  node_id TEXT NOT NULL,
  input_hash TEXT NOT NULL,
  execution_fingerprint TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('queued','submitting','accepted','running','succeeded','failed','uncertain','cancelled')),
  output_asset_hash TEXT REFERENCES assets(asset_hash),
  last_event_id TEXT NOT NULL REFERENCES events(event_id),
  seq INTEGER NOT NULL, -- mvp: order inside the run
  provider TEXT NOT NULL, -- mvp
  model TEXT NOT NULL, -- mvp
  step_json TEXT NOT NULL CHECK(json_valid(step_json)), -- mvp: the priced step, request included
  provider_task_id TEXT, -- mvp
  estimate_micros INTEGER NOT NULL, -- mvp
  maximum_micros INTEGER NOT NULL, -- mvp
  actual_micros INTEGER, -- mvp
  failure_json TEXT, -- mvp
  facts_json TEXT, -- mvp
  started_at TEXT, -- mvp
  finished_at TEXT -- mvp
);
CREATE INDEX IF NOT EXISTS jobs_input ON jobs(input_hash, state);
CREATE INDEX IF NOT EXISTS jobs_node ON jobs(node_id);
CREATE INDEX IF NOT EXISTS jobs_output ON jobs(output_asset_hash);
CREATE TABLE IF NOT EXISTS attempts (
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
CREATE TABLE IF NOT EXISTS receipts (
  provider TEXT NOT NULL,
  receipt_id TEXT NOT NULL,
  job_id TEXT NOT NULL REFERENCES jobs(job_id),
  payload_json TEXT NOT NULL CHECK(json_valid(payload_json)),
  recorded_event_id TEXT NOT NULL REFERENCES events(event_id),
  PRIMARY KEY(provider, receipt_id)
);
CREATE TRIGGER IF NOT EXISTS receipts_no_update BEFORE UPDATE ON receipts
BEGIN SELECT RAISE(ABORT, 'receipts are immutable'); END;
CREATE TRIGGER IF NOT EXISTS receipts_no_delete BEFORE DELETE ON receipts
BEGIN SELECT RAISE(ABORT, 'receipts are immutable'); END;

-- A provider task can finish before the local process records the job. This binding is the durable
-- completion receipt: retrying completion must replay the local job, not create another take.
CREATE TABLE IF NOT EXISTS provider_completions (
  provider TEXT NOT NULL,
  provider_task_id TEXT NOT NULL,
  job_id TEXT NOT NULL REFERENCES jobs(job_id),
  output_asset_hash TEXT REFERENCES assets(asset_hash),
  result_json TEXT CHECK(result_json IS NULL OR json_valid(result_json)),
  facts_json TEXT NOT NULL CHECK(json_valid(facts_json)),
  actual_micros INTEGER,
  recorded_event_id TEXT NOT NULL REFERENCES events(event_id),
  completed_at TEXT NOT NULL,
  PRIMARY KEY(provider, provider_task_id),
  UNIQUE(job_id)
);
CREATE TRIGGER IF NOT EXISTS provider_completions_no_update BEFORE UPDATE ON provider_completions
BEGIN SELECT RAISE(ABORT, 'provider completion receipts are immutable'); END;
CREATE TRIGGER IF NOT EXISTS provider_completions_no_delete BEFORE DELETE ON provider_completions
BEGIN SELECT RAISE(ABORT, 'provider completion receipts are immutable'); END;
CREATE INDEX IF NOT EXISTS provider_completions_job ON provider_completions(job_id);

-- In P0 a local mirror of the Mossland ledger; in the MVP (bring your own key) the local record itself.
CREATE TABLE IF NOT EXISTS ledger_entries (
  entry_id TEXT PRIMARY KEY,
  server_entry_id TEXT NOT NULL UNIQUE,
  run_id TEXT NOT NULL REFERENCES runs(run_id),
  kind TEXT NOT NULL CHECK(kind IN ('hold','release','charge','refund','provider_cost')),
  currency TEXT NOT NULL CHECK(currency = 'CNY'),
  amount_micros INTEGER NOT NULL CHECK(typeof(amount_micros) = 'integer' AND amount_micros >= 0 AND amount_micros <= 9000000000000),
  recorded_event_id TEXT NOT NULL REFERENCES events(event_id)
);
CREATE TRIGGER IF NOT EXISTS ledger_no_update BEFORE UPDATE ON ledger_entries
BEGIN SELECT RAISE(ABORT, 'ledger entries are immutable'); END;
CREATE TRIGGER IF NOT EXISTS ledger_no_delete BEFORE DELETE ON ledger_entries
BEGIN SELECT RAISE(ABORT, 'ledger entries are immutable'); END;
CREATE TABLE IF NOT EXISTS outbox (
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
CREATE INDEX IF NOT EXISTS outbox_pending ON outbox(state, lease_until);

-- mvp: the local gateway's records (the Mossland gateway owns these in P0).
CREATE TABLE IF NOT EXISTS quotes (
  quote_id TEXT PRIMARY KEY,
  plan_fingerprint TEXT NOT NULL,
  plan_json TEXT NOT NULL CHECK(json_valid(plan_json)),
  branch_id TEXT NOT NULL,
  head TEXT NOT NULL,
  intent_revision INTEGER NOT NULL,
  estimate_micros INTEGER NOT NULL,
  maximum_micros INTEGER NOT NULL,
  price_book_version TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  actor TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS quote_agent_context (
  quote_id TEXT PRIMARY KEY REFERENCES quotes(quote_id),
  turn_id TEXT
);
CREATE TABLE IF NOT EXISTS approvals (
  approval_id TEXT PRIMARY KEY,
  quote_id TEXT NOT NULL REFERENCES quotes(quote_id),
  plan_fingerprint TEXT NOT NULL,
  grant_id TEXT NOT NULL,
  policy_version TEXT NOT NULL,
  actor TEXT NOT NULL,
  created_at TEXT NOT NULL,
  consumed_by_run TEXT UNIQUE
);
CREATE TABLE IF NOT EXISTS approval_requests (
  request_id TEXT PRIMARY KEY,
  quote_id TEXT NOT NULL REFERENCES quotes(quote_id),
  turn_id TEXT,
  work_item_id TEXT,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL,
  withdrawn_at TEXT
);
CREATE INDEX IF NOT EXISTS approval_requests_quote ON approval_requests(quote_id, created_at);
CREATE TABLE IF NOT EXISTS approval_provenance (
  approval_id TEXT PRIMARY KEY REFERENCES approvals(approval_id),
  turn_id TEXT,
  work_item_id TEXT,
  CHECK(turn_id IS NOT NULL OR work_item_id IS NOT NULL)
);
-- mvp: files the person picked; the renderer only ever holds the opaque grant id.
CREATE TABLE IF NOT EXISTS file_grants (
  grant_id TEXT PRIMARY KEY,
  path TEXT NOT NULL,
  kind TEXT NOT NULL,
  created_at TEXT NOT NULL,
  consumed_at TEXT
);
`;
