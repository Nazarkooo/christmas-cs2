ALTER TYPE "public"."tx_category" ADD VALUE 'DONATION_BONUS';--> statement-breakpoint
CREATE TABLE "donations" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"kind" text NOT NULL,
	"user_id" text,
	"player_id" text,
	"amount" integer NOT NULL,
	"note" text,
	"created_by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "donation_amount_positive" CHECK ("donations"."amount" > 0),
	CONSTRAINT "donation_kind" CHECK ("donations"."kind" in ('PLAYER','SPECTATOR')),
	CONSTRAINT "donation_owner" CHECK ("donations"."user_id" is not null or "donations"."player_id" is not null)
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "spectator" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "display_name" text;--> statement-breakpoint
ALTER TABLE "donations" ADD CONSTRAINT "donations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "donations" ADD CONSTRAINT "donations_player_id_player_profiles_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."player_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "donations" ADD CONSTRAINT "donations_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "donation_user_idx" ON "donations" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "donation_player_idx" ON "donations" USING btree ("player_id");