CREATE TABLE "express_bets" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"user_id" text NOT NULL,
	"tournament_id" text NOT NULL,
	"stake" integer NOT NULL,
	"odds" numeric(10, 2) NOT NULL,
	"potential_payout" integer NOT NULL,
	"status" "prediction_status" DEFAULT 'OPEN' NOT NULL,
	"payout" integer,
	"stake_transaction_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"settled_at" timestamp with time zone,
	CONSTRAINT "express_stake_positive" CHECK ("express_bets"."stake" > 0)
);
--> statement-breakpoint
CREATE TABLE "express_legs" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"express_id" text NOT NULL,
	"match_id" text NOT NULL,
	"market" "prediction_market" NOT NULL,
	"map_order" integer DEFAULT 0 NOT NULL,
	"prop_id" text,
	"selection" text NOT NULL,
	"odds" numeric(6, 2) NOT NULL,
	"title" text NOT NULL,
	"pick" text NOT NULL,
	"status" text DEFAULT 'OPEN' NOT NULL,
	CONSTRAINT "express_leg_status" CHECK ("express_legs"."status" in ('OPEN','WON','LOST','VOID'))
);
--> statement-breakpoint
ALTER TABLE "express_bets" ADD CONSTRAINT "express_bets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "express_bets" ADD CONSTRAINT "express_bets_tournament_id_tournaments_id_fk" FOREIGN KEY ("tournament_id") REFERENCES "public"."tournaments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "express_bets" ADD CONSTRAINT "express_bets_stake_transaction_id_appex_coin_transactions_id_fk" FOREIGN KEY ("stake_transaction_id") REFERENCES "public"."appex_coin_transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "express_legs" ADD CONSTRAINT "express_legs_express_id_express_bets_id_fk" FOREIGN KEY ("express_id") REFERENCES "public"."express_bets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "express_legs" ADD CONSTRAINT "express_legs_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "express_legs" ADD CONSTRAINT "express_legs_prop_id_match_props_id_fk" FOREIGN KEY ("prop_id") REFERENCES "public"."match_props"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "express_user_idx" ON "express_bets" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "express_one_leg_per_match" ON "express_legs" USING btree ("express_id","match_id");--> statement-breakpoint
CREATE INDEX "express_leg_match_idx" ON "express_legs" USING btree ("match_id");