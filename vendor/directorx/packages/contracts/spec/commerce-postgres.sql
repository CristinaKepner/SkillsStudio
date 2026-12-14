-- Proposed Mossland migration, PostgreSQL 16+. Not applied to a deployed service.
-- The existing Mossland account ID must be mapped to accounts.id by the integration owner.
BEGIN;
CREATE SCHEMA directorx_commerce;
SET search_path TO directorx_commerce, public;
CREATE TABLE accounts (
 id uuid PRIMARY KEY, currency text NOT NULL CHECK(currency='CNY'),
 balance_micros bigint NOT NULL DEFAULT 0 CHECK(balance_micros>=0),
 reserved_micros bigint NOT NULL DEFAULT 0 CHECK(reserved_micros>=0),
 frozen boolean NOT NULL DEFAULT false, revision bigint NOT NULL DEFAULT 0,
 CHECK(reserved_micros<=balance_micros), CHECK(balance_micros<=9000000000000)
);
CREATE TABLE catalog_versions (
 sku_id text NOT NULL, version text NOT NULL, kind text NOT NULL CHECK(kind IN('topup','subscription')),
 amount_minor bigint NOT NULL CHECK(amount_minor>0), credit_micros bigint NOT NULL CHECK(credit_micros>0),
 currency text NOT NULL CHECK(currency='CNY'), valid_from timestamptz NOT NULL,
 valid_until timestamptz, enabled boolean NOT NULL DEFAULT false,
 PRIMARY KEY(sku_id,version),CHECK(valid_until IS NULL OR valid_until>valid_from)
);
CREATE TABLE orders (
 id uuid PRIMARY KEY, account_id uuid NOT NULL REFERENCES accounts, sku_id text NOT NULL, sku_version text NOT NULL,
 provider text NOT NULL CHECK(provider IN('wechat_native','alipay','stripe_checkout')),
 merchant_id text NOT NULL, provider_order_id text NOT NULL, provider_transaction_id text,
 amount_minor bigint NOT NULL CHECK(amount_minor>0), currency text NOT NULL CHECK(currency='CNY'),
 credit_micros bigint NOT NULL CHECK(credit_micros>0),
 state text NOT NULL CHECK(state IN('created','pending','paid','expired','closed','refund_pending','partially_refunded','refunded','disputed')),
 refunded_minor bigint NOT NULL DEFAULT 0 CHECK(refunded_minor>=0 AND refunded_minor<=amount_minor),
 version bigint NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL,
 FOREIGN KEY(sku_id,sku_version) REFERENCES catalog_versions(sku_id,version),
 UNIQUE(provider,merchant_id,provider_order_id), UNIQUE(provider,merchant_id,provider_transaction_id)
);
CREATE INDEX orders_reconcile ON orders(state,created_at) WHERE state IN('created','pending','refund_pending');
CREATE TABLE idempotency (
 account_id uuid NOT NULL REFERENCES accounts, scope text NOT NULL, key uuid NOT NULL,
 body_hash bytea NOT NULL CHECK(octet_length(body_hash)=32),
 response_status integer NOT NULL, response_body jsonb NOT NULL,
 committed_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(account_id,scope,key)
);
CREATE TABLE webhook_inbox (
 provider text NOT NULL, merchant_id text NOT NULL, event_id text NOT NULL,
 raw_body_hash bytea NOT NULL CHECK(octet_length(raw_body_hash)=32),
 payload_ciphertext bytea NOT NULL, key_id text NOT NULL,
 state text NOT NULL CHECK(state IN('received','processing','applied','quarantined')),
 received_at timestamptz NOT NULL DEFAULT now(), lease_until timestamptz, attempts integer NOT NULL DEFAULT 0,
 PRIMARY KEY(provider,merchant_id,event_id)
);
CREATE TABLE journal (
 id uuid PRIMARY KEY, account_id uuid NOT NULL REFERENCES accounts, kind text NOT NULL,
 reference_id text NOT NULL, currency text NOT NULL CHECK(currency='CNY'),
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(account_id,kind,reference_id)
);
CREATE TABLE postings (
 journal_id uuid NOT NULL REFERENCES journal, line integer NOT NULL CHECK(line>=0),
 account_code text NOT NULL, delta_micros bigint NOT NULL CHECK(delta_micros<>0),
 PRIMARY KEY(journal_id,line)
);
CREATE FUNCTION reject_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'append-only record'; END $$;
CREATE TRIGGER journal_immutable BEFORE UPDATE OR DELETE ON journal FOR EACH ROW EXECUTE FUNCTION reject_mutation();
CREATE TRIGGER postings_immutable BEFORE UPDATE OR DELETE ON postings FOR EACH ROW EXECUTE FUNCTION reject_mutation();
CREATE FUNCTION assert_balanced() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE jid uuid; total numeric; lines bigint;
BEGIN
 IF TG_TABLE_NAME='journal' THEN jid:=NEW.id; ELSE jid:=NEW.journal_id; END IF;
 SELECT COALESCE(sum(delta_micros),0),count(*) INTO total,lines FROM directorx_commerce.postings WHERE journal_id=jid;
 IF total<>0 OR lines<2 THEN RAISE EXCEPTION 'unbalanced journal %',jid; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER journal_balanced AFTER INSERT ON journal DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION assert_balanced();
CREATE CONSTRAINT TRIGGER posting_balanced AFTER INSERT ON postings DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION assert_balanced();
CREATE TABLE credit_lots (
 id uuid PRIMARY KEY, account_id uuid NOT NULL REFERENCES accounts, source_journal_id uuid NOT NULL REFERENCES journal,
 origin text NOT NULL CHECK(origin IN('cash','promotion','training_reward','plan_period')),
 original_micros bigint NOT NULL CHECK(original_micros>0), available_micros bigint NOT NULL CHECK(available_micros>=0),
 reserved_micros bigint NOT NULL DEFAULT 0 CHECK(reserved_micros>=0), expires_at timestamptz,
 refundable boolean NOT NULL, revision bigint NOT NULL DEFAULT 0,
 CHECK(available_micros+reserved_micros<=original_micros)
);
CREATE TABLE reservations (
 id uuid PRIMARY KEY, account_id uuid NOT NULL REFERENCES accounts, project_id uuid NOT NULL,
 purpose text NOT NULL CHECK(purpose IN('render','refund')), reference_id uuid NOT NULL,
 maximum_micros bigint NOT NULL CHECK(maximum_micros>0),
 state text NOT NULL CHECK(state IN('active','reconciling','settled','released')),
 expires_at timestamptz NOT NULL, revision bigint NOT NULL DEFAULT 0,
 UNIQUE(account_id,purpose,reference_id)
);
CREATE TABLE lot_allocations (
 reservation_id uuid NOT NULL REFERENCES reservations, lot_id uuid NOT NULL REFERENCES credit_lots,
 amount_micros bigint NOT NULL CHECK(amount_micros>0), PRIMARY KEY(reservation_id,lot_id)
);
CREATE TABLE refunds (
 id uuid PRIMARY KEY, order_id uuid NOT NULL REFERENCES orders, account_id uuid NOT NULL REFERENCES accounts,
 provider_refund_id text, amount_minor bigint NOT NULL CHECK(amount_minor>0), credit_micros bigint NOT NULL CHECK(credit_micros>0),
 state text NOT NULL CHECK(state IN('requested','reserved','submitted','uncertain','succeeded','failed')),
 reservation_id uuid NOT NULL REFERENCES reservations, revision bigint NOT NULL DEFAULT 0,
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(order_id,provider_refund_id)
);
CREATE TABLE subscriptions (
 id uuid PRIMARY KEY, account_id uuid NOT NULL REFERENCES accounts, plan_id text NOT NULL, plan_version text NOT NULL,
 provider text NOT NULL, external_id text NOT NULL, state text NOT NULL CHECK(state IN('incomplete','trialing','active','past_due','cancel_at_period_end','cancelled')),
 period_start timestamptz NOT NULL, period_end timestamptz NOT NULL, revision bigint NOT NULL DEFAULT 0,
 UNIQUE(provider,external_id), CHECK(period_end>period_start)
);
CREATE TABLE entitlements (
 account_id uuid NOT NULL REFERENCES accounts, feature text NOT NULL, source_id text NOT NULL,
 valid_from timestamptz NOT NULL, valid_until timestamptz, enabled boolean NOT NULL, quota bigint,
 revision bigint NOT NULL DEFAULT 0, PRIMARY KEY(account_id,feature,source_id), CHECK(quota IS NULL OR quota>=0)
);
CREATE TABLE outbox (
 id uuid PRIMARY KEY, topic text NOT NULL, aggregate_id uuid NOT NULL, version bigint NOT NULL,
 payload jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), lease_until timestamptz,
 delivered_at timestamptz, attempts integer NOT NULL DEFAULT 0, UNIQUE(topic,aggregate_id,version)
);
CREATE INDEX outbox_ready ON outbox(created_at) WHERE delivered_at IS NULL;
-- Lock order for writers: account -> project cap -> order/run -> lot IDs sorted -> reservation.
-- App role gets only required DML; no schema ownership, TRUNCATE or trigger-disable privileges.
-- A down migration MUST NOT drop money records. Roll back binaries; repair forward with reviewed migrations.
COMMIT;
