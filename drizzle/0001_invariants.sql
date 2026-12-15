-- Ledger and audit rows are append-only: block UPDATE and DELETE at the database level.
CREATE OR REPLACE FUNCTION appex_forbid_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% rows are immutable', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER appex_coin_transactions_immutable BEFORE UPDATE OR DELETE ON appex_coin_transactions
  FOR EACH ROW EXECUTE FUNCTION appex_forbid_mutation();
--> statement-breakpoint
CREATE TRIGGER admin_audit_logs_immutable BEFORE UPDATE OR DELETE ON admin_audit_logs
  FOR EACH ROW EXECUTE FUNCTION appex_forbid_mutation();
--> statement-breakpoint
CREATE TRIGGER prediction_settlements_immutable BEFORE UPDATE OR DELETE ON prediction_settlements
  FOR EACH ROW EXECUTE FUNCTION appex_forbid_mutation();
--> statement-breakpoint
-- A wallet balance may only change together with a ledger row: the balance must always equal the sum of its transactions.
CREATE OR REPLACE FUNCTION appex_check_wallet_ledger() RETURNS trigger AS $$
DECLARE s integer; b integer;
BEGIN
  -- Deferred: compare the wallet's committed-state balance (not the row image of the triggering event).
  SELECT balance INTO b FROM appex_coin_wallets WHERE id = NEW.id;
  IF b IS NULL THEN RETURN NULL; END IF;
  SELECT coalesce(sum(amount), 0) INTO s FROM appex_coin_transactions WHERE wallet_id = NEW.id;
  IF s <> b THEN
    RAISE EXCEPTION 'wallet % balance % does not match ledger sum %', NEW.id, b, s;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER appex_wallet_matches_ledger AFTER INSERT OR UPDATE ON appex_coin_wallets
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION appex_check_wallet_ledger();
