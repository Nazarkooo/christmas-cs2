ALTER TYPE "public"."prediction_market" ADD VALUE 'PROP';--> statement-breakpoint
ALTER TYPE "public"."tournament_format" ADD VALUE 'GROUPS_PLAYOFFS';--> statement-breakpoint
CREATE TABLE "match_props" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"match_id" text NOT NULL,
	"key" text NOT NULL,
	"title_en" text NOT NULL,
	"title_uk" text NOT NULL,
	"odds_yes" numeric(6, 2) NOT NULL,
	"odds_no" numeric(6, 2) NOT NULL,
	"auto" text,
	"result" text,
	"settled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DROP INDEX "one_prediction_per_market";--> statement-breakpoint
ALTER TABLE "predictions" ADD COLUMN "prop_id" text;--> statement-breakpoint
ALTER TABLE "teams" ADD COLUMN "group_label" text;--> statement-breakpoint
ALTER TABLE "match_props" ADD CONSTRAINT "match_props_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "match_prop_key_idx" ON "match_props" USING btree ("match_id","key");--> statement-breakpoint
CREATE UNIQUE INDEX "one_prediction_per_market_v2" ON "predictions" USING btree ("user_id","tournament_id",coalesce("match_id", ''),"market","map_order",coalesce("prop_id", ''));