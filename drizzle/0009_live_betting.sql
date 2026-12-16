DROP INDEX "one_prediction_per_market_v2";--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "live" jsonb;--> statement-breakpoint
ALTER TABLE "predictions" ADD COLUMN "live" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "one_prediction_per_market_v3" ON "predictions" USING btree ("user_id","tournament_id",coalesce("match_id", ''),"market","map_order",coalesce("prop_id", ''),"live");