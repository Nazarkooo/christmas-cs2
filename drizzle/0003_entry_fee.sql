ALTER TABLE "player_profiles" ADD COLUMN "entry_fee_paid" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "player_profiles" ADD COLUMN "entry_fee_paid_at" timestamp with time zone;