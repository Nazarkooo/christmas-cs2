CREATE TYPE "public"."map_source" AS ENUM('FASTCUP', 'MANUAL', 'FORFEIT');--> statement-breakpoint
CREATE TYPE "public"."match_status" AS ENUM('UPCOMING', 'LIVE', 'COMPLETED', 'POSTPONED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."member_role" AS ENUM('STARTER', 'SUBSTITUTE');--> statement-breakpoint
CREATE TYPE "public"."prediction_market" AS ENUM('MATCH_WINNER', 'EXACT_SCORE', 'MAP_WINNER', 'CHAMPION');--> statement-breakpoint
CREATE TYPE "public"."prediction_status" AS ENUM('OPEN', 'WON', 'LOST', 'REFUNDED');--> statement-breakpoint
CREATE TYPE "public"."redemption_status" AS ENUM('PENDING', 'APPROVED', 'REJECTED', 'PROCESSING', 'DELIVERED');--> statement-breakpoint
CREATE TYPE "public"."registration_type" AS ENUM('SOLO', 'TEAM');--> statement-breakpoint
CREATE TYPE "public"."review_status" AS ENUM('PENDING', 'APPROVED', 'REJECTED');--> statement-breakpoint
CREATE TYPE "public"."stage_status" AS ENUM('PENDING', 'ACTIVE', 'COMPLETED');--> statement-breakpoint
CREATE TYPE "public"."stage_type" AS ENUM('SWISS', 'ROUND_ROBIN', 'PLAYOFF');--> statement-breakpoint
CREATE TYPE "public"."steam_status" AS ENUM('UNVERIFIED', 'VERIFIED', 'PENDING_MANUAL_REVIEW', 'REJECTED');--> statement-breakpoint
CREATE TYPE "public"."steam_visibility" AS ENUM('PUBLIC', 'PRIVATE', 'FRIENDS_ONLY', 'UNKNOWN');--> statement-breakpoint
CREATE TYPE "public"."sync_provider" AS ENUM('STEAM', 'FASTCUP', 'EMAIL');--> statement-breakpoint
CREATE TYPE "public"."sync_status" AS ENUM('SUCCESS', 'ERROR', 'DUPLICATE', 'SKIPPED');--> statement-breakpoint
CREATE TYPE "public"."team_status" AS ENUM('PENDING', 'APPROVED', 'REJECTED', 'DISQUALIFIED');--> statement-breakpoint
CREATE TYPE "public"."token_type" AS ENUM('ACTIVATION', 'PASSWORD_RESET');--> statement-breakpoint
CREATE TYPE "public"."tournament_format" AS ENUM('SWISS_PLAYOFFS', 'ROUND_ROBIN_PLAYOFFS', 'ROUND_ROBIN', 'PLAYOFFS');--> statement-breakpoint
CREATE TYPE "public"."tournament_status" AS ENUM('DRAFT', 'REGISTRATION', 'ONGOING', 'COMPLETED');--> statement-breakpoint
CREATE TYPE "public"."tx_category" AS ENUM('WELCOME_BONUS', 'PREDICTION_STAKE', 'PREDICTION_PAYOUT', 'PREDICTION_REFUND', 'REWARD_REDEMPTION', 'REWARD_REFUND', 'ADMIN_ADJUSTMENT', 'CHALLENGE_REWARD');--> statement-breakpoint
CREATE TYPE "public"."user_status" AS ENUM('PENDING_ACTIVATION', 'ACTIVE', 'SUSPENDED');--> statement-breakpoint
CREATE TABLE "achievements" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"key" text NOT NULL,
	"name_en" text NOT NULL,
	"name_uk" text NOT NULL,
	"desc_en" text NOT NULL,
	"desc_uk" text NOT NULL,
	"rarity" text DEFAULT 'COMMON' NOT NULL,
	"xp" integer DEFAULT 50 NOT NULL,
	"metric" text NOT NULL,
	"threshold" real NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL,
	"christmas" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "achievements_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "activity_events" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"tournament_id" text,
	"type" text NOT NULL,
	"message" text NOT NULL,
	"message_uk" text NOT NULL,
	"link" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "admin_audit_logs" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"actor_id" text,
	"actor_name" text NOT NULL,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text,
	"before" jsonb,
	"after" jsonb,
	"reason" text,
	"ip" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "auth_tokens" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"token_hash" text NOT NULL,
	"user_id" text NOT NULL,
	"type" "token_type" NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "auth_tokens_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "match_maps" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"match_id" text NOT NULL,
	"order" integer NOT NULL,
	"map_name" text NOT NULL,
	"score_a" integer NOT NULL,
	"score_b" integer NOT NULL,
	"source" "map_source" NOT NULL,
	"fastcup_key" text,
	"fastcup_url" text,
	"rounds" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "match_maps_fastcup_key_unique" UNIQUE("fastcup_key")
);
--> statement-breakpoint
CREATE TABLE "match_results" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"match_id" text NOT NULL,
	"winner_id" text NOT NULL,
	"maps_a" integer NOT NULL,
	"maps_b" integer NOT NULL,
	"rounds_a" integer NOT NULL,
	"rounds_b" integer NOT NULL,
	"is_forfeit" boolean DEFAULT false NOT NULL,
	"confirmed_by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "match_results_match_id_unique" UNIQUE("match_id")
);
--> statement-breakpoint
CREATE TABLE "matches" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"tournament_id" text NOT NULL,
	"stage_id" text NOT NULL,
	"round" integer NOT NULL,
	"slot" integer DEFAULT 0 NOT NULL,
	"label" text,
	"team_a_id" text,
	"team_b_id" text,
	"bo" integer DEFAULT 1 NOT NULL,
	"status" "match_status" DEFAULT 'UPCOMING' NOT NULL,
	"scheduled_at" timestamp with time zone,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"maps_a" integer DEFAULT 0 NOT NULL,
	"maps_b" integer DEFAULT 0 NOT NULL,
	"winner_id" text,
	"is_forfeit" boolean DEFAULT false NOT NULL,
	"mvp_player_id" text,
	"mvp_approved" boolean DEFAULT false NOT NULL,
	"predictions_open" boolean DEFAULT true NOT NULL,
	"next_match_id" text,
	"next_slot" text,
	"loser_next_match_id" text,
	"loser_next_slot" text,
	"pre_match_prob_a" real,
	"is_final" boolean DEFAULT false NOT NULL,
	"is_third_place" boolean DEFAULT false NOT NULL,
	"lobby_url" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"user_id" text NOT NULL,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"link" text,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "permissions" (
	"key" text PRIMARY KEY NOT NULL,
	"description" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "player_achievements" (
	"player_id" text NOT NULL,
	"achievement_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "player_achievements_player_id_achievement_id_pk" PRIMARY KEY("player_id","achievement_id")
);
--> statement-breakpoint
CREATE TABLE "player_awards" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"tournament_id" text NOT NULL,
	"award_key" text NOT NULL,
	"player_id" text NOT NULL,
	"rank" integer NOT NULL,
	"value" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "player_match_stats" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"map_id" text NOT NULL,
	"match_id" text NOT NULL,
	"player_id" text,
	"team_id" text,
	"side" text NOT NULL,
	"source_nick" text NOT NULL,
	"fastcup_profile_id" text,
	"is_substitute" boolean DEFAULT false NOT NULL,
	"rounds" integer NOT NULL,
	"kills" integer NOT NULL,
	"deaths" integer NOT NULL,
	"assists" integer NOT NULL,
	"adr" real NOT NULL,
	"hs_pct" real NOT NULL,
	"first_kills" integer,
	"first_deaths" integer,
	"clutches_won" integer,
	"multi_kills" integer[],
	"pistol_round_kills" integer,
	"awp_kills" integer,
	"rifle_kills" integer,
	"pistol_kills" integer,
	"utility_damage" integer,
	"rating" real NOT NULL,
	"manually_corrected" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "player_profiles" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"user_id" text,
	"full_name" text NOT NULL,
	"nickname" text NOT NULL,
	"email" text NOT NULL,
	"avatar_url" text,
	"steam_account_id" text,
	"fastcup_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	"free_agent" boolean DEFAULT false NOT NULL,
	"approved" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "player_profiles_user_id_unique" UNIQUE("user_id"),
	CONSTRAINT "player_profiles_steam_account_id_unique" UNIQUE("steam_account_id")
);
--> statement-breakpoint
CREATE TABLE "player_rankings" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"tournament_id" text NOT NULL,
	"player_id" text NOT NULL,
	"position" integer NOT NULL,
	"previous_position" integer,
	"score" real NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "player_xp" (
	"player_id" text PRIMARY KEY NOT NULL,
	"xp" integer DEFAULT 0 NOT NULL,
	"level" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "prediction_settlements" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"prediction_id" text NOT NULL,
	"outcome" "prediction_status" NOT NULL,
	"payout" integer NOT NULL,
	"transaction_id" text,
	"settled_by_id" text,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "prediction_settlements_prediction_id_unique" UNIQUE("prediction_id")
);
--> statement-breakpoint
CREATE TABLE "predictions" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"user_id" text NOT NULL,
	"tournament_id" text NOT NULL,
	"match_id" text,
	"market" "prediction_market" NOT NULL,
	"map_order" integer DEFAULT 0 NOT NULL,
	"selection" text NOT NULL,
	"odds" numeric(6, 2) NOT NULL,
	"stake" integer NOT NULL,
	"potential_payout" integer NOT NULL,
	"status" "prediction_status" DEFAULT 'OPEN' NOT NULL,
	"stake_transaction_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pred_stake_positive" CHECK ("predictions"."stake" > 0)
);
--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"count" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "registrations" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"tournament_id" text NOT NULL,
	"type" "registration_type" NOT NULL,
	"status" "review_status" DEFAULT 'PENDING' NOT NULL,
	"player_id" text,
	"team_id" text,
	"contact_email" text NOT NULL,
	"reviewed_by_id" text,
	"reviewed_at" timestamp with time zone,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reward_redemptions" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"reward_id" text NOT NULL,
	"user_id" text NOT NULL,
	"price" integer NOT NULL,
	"status" "redemption_status" DEFAULT 'PENDING' NOT NULL,
	"transaction_id" text,
	"refund_transaction_id" text,
	"note" text,
	"handled_by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rewards" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"slug" text NOT NULL,
	"name_en" text NOT NULL,
	"name_uk" text NOT NULL,
	"desc_en" text NOT NULL,
	"desc_uk" text NOT NULL,
	"price" integer NOT NULL,
	"stock" integer,
	"image_url" text,
	"category" text DEFAULT 'MERCH' NOT NULL,
	"requires_approval" boolean DEFAULT true NOT NULL,
	"christmas_exclusive" boolean DEFAULT false NOT NULL,
	"required_achievement_key" text,
	"min_level" integer,
	"max_per_user" integer,
	"active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rewards_slug_unique" UNIQUE("slug"),
	CONSTRAINT "reward_price_positive" CHECK ("rewards"."price" > 0),
	CONSTRAINT "reward_stock_non_negative" CHECK ("rewards"."stock" is null or "rewards"."stock" >= 0)
);
--> statement-breakpoint
CREATE TABLE "role_permissions" (
	"role_id" text NOT NULL,
	"permission" text NOT NULL,
	CONSTRAINT "role_permissions_role_id_permission_pk" PRIMARY KEY("role_id","permission")
);
--> statement-breakpoint
CREATE TABLE "roles" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"is_system" boolean DEFAULT true NOT NULL,
	CONSTRAINT "roles_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"token_hash" text NOT NULL,
	"user_id" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"ip" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "steam_accounts" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"steam_id64" text,
	"profile_url" text NOT NULL,
	"persona_name" text,
	"avatar_url" text,
	"visibility" "steam_visibility" DEFAULT 'UNKNOWN' NOT NULL,
	"cs2_minutes" integer,
	"status" "steam_status" DEFAULT 'UNVERIFIED' NOT NULL,
	"status_reason" text,
	"last_checked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "steam_accounts_steam_id64_unique" UNIQUE("steam_id64")
);
--> statement-breakpoint
CREATE TABLE "steam_verifications" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"steam_account_id" text NOT NULL,
	"status" "steam_status" NOT NULL,
	"source" text NOT NULL,
	"visibility" "steam_visibility" DEFAULT 'UNKNOWN' NOT NULL,
	"cs2_minutes" integer,
	"message" text NOT NULL,
	"reviewer_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "integration_sync_logs" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"provider" "sync_provider" NOT NULL,
	"action" text NOT NULL,
	"status" "sync_status" NOT NULL,
	"match_id" text,
	"external_id" text,
	"message" text NOT NULL,
	"actor_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "team_invites" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"team_id" text NOT NULL,
	"player_id" text NOT NULL,
	"invited_by_id" text,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "team_members" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"team_id" text NOT NULL,
	"player_id" text NOT NULL,
	"role" "member_role" DEFAULT 'STARTER' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"left_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "team_rankings" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"tournament_id" text NOT NULL,
	"team_id" text NOT NULL,
	"position" integer NOT NULL,
	"previous_position" integer,
	"score" real NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "teams" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"tournament_id" text NOT NULL,
	"name" text NOT NULL,
	"tag" text NOT NULL,
	"logo_url" text,
	"captain_id" text,
	"status" "team_status" DEFAULT 'PENDING' NOT NULL,
	"seed" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tournament_stages" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"tournament_id" text NOT NULL,
	"type" "stage_type" NOT NULL,
	"order" integer NOT NULL,
	"status" "stage_status" DEFAULT 'PENDING' NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tournaments" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"edition" integer NOT NULL,
	"status" "tournament_status" DEFAULT 'REGISTRATION' NOT NULL,
	"format" "tournament_format" DEFAULT 'SWISS_PLAYOFFS' NOT NULL,
	"is_current" boolean DEFAULT true NOT NULL,
	"settings" jsonb NOT NULL,
	"registration_deadline" timestamp with time zone,
	"start_at" timestamp with time zone,
	"playoffs_at" timestamp with time zone,
	"final_at" timestamp with time zone,
	"champion_team_id" text,
	"runner_up_team_id" text,
	"third_team_id" text,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tournaments_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "appex_coin_transactions" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"wallet_id" text NOT NULL,
	"amount" integer NOT NULL,
	"balance_after" integer NOT NULL,
	"category" "tx_category" NOT NULL,
	"reason" text NOT NULL,
	"ref_type" text,
	"ref_id" text,
	"idempotency_key" text NOT NULL,
	"actor_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "appex_coin_transactions_idempotency_key_unique" UNIQUE("idempotency_key"),
	CONSTRAINT "tx_amount_non_zero" CHECK ("appex_coin_transactions"."amount" <> 0)
);
--> statement-breakpoint
CREATE TABLE "user_roles" (
	"user_id" text NOT NULL,
	"role_id" text NOT NULL,
	CONSTRAINT "user_roles_user_id_role_id_pk" PRIMARY KEY("user_id","role_id")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"username" text NOT NULL,
	"email" text NOT NULL,
	"password_hash" text,
	"must_change_password" boolean DEFAULT true NOT NULL,
	"status" "user_status" DEFAULT 'PENDING_ACTIVATION' NOT NULL,
	"lang" text DEFAULT 'uk' NOT NULL,
	"last_login_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_username_unique" UNIQUE("username"),
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "votes" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"tournament_id" text NOT NULL,
	"voter_id" text NOT NULL,
	"player_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "appex_coin_wallets" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"user_id" text NOT NULL,
	"balance" integer DEFAULT 0 NOT NULL,
	"total_earned" integer DEFAULT 0 NOT NULL,
	"total_spent" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "appex_coin_wallets_user_id_unique" UNIQUE("user_id"),
	CONSTRAINT "wallet_balance_non_negative" CHECK ("appex_coin_wallets"."balance" >= 0)
);
--> statement-breakpoint
CREATE TABLE "xp_events" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"player_id" text NOT NULL,
	"amount" integer NOT NULL,
	"reason" text NOT NULL,
	"source_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "xp_events_source_key_unique" UNIQUE("source_key")
);
--> statement-breakpoint
ALTER TABLE "admin_audit_logs" ADD CONSTRAINT "admin_audit_logs_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth_tokens" ADD CONSTRAINT "auth_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_maps" ADD CONSTRAINT "match_maps_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_results" ADD CONSTRAINT "match_results_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_results" ADD CONSTRAINT "match_results_winner_id_teams_id_fk" FOREIGN KEY ("winner_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_results" ADD CONSTRAINT "match_results_confirmed_by_id_users_id_fk" FOREIGN KEY ("confirmed_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_tournament_id_tournaments_id_fk" FOREIGN KEY ("tournament_id") REFERENCES "public"."tournaments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_stage_id_tournament_stages_id_fk" FOREIGN KEY ("stage_id") REFERENCES "public"."tournament_stages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_team_a_id_teams_id_fk" FOREIGN KEY ("team_a_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_team_b_id_teams_id_fk" FOREIGN KEY ("team_b_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_winner_id_teams_id_fk" FOREIGN KEY ("winner_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_mvp_player_id_player_profiles_id_fk" FOREIGN KEY ("mvp_player_id") REFERENCES "public"."player_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_achievements" ADD CONSTRAINT "player_achievements_player_id_player_profiles_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."player_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_achievements" ADD CONSTRAINT "player_achievements_achievement_id_achievements_id_fk" FOREIGN KEY ("achievement_id") REFERENCES "public"."achievements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_awards" ADD CONSTRAINT "player_awards_tournament_id_tournaments_id_fk" FOREIGN KEY ("tournament_id") REFERENCES "public"."tournaments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_awards" ADD CONSTRAINT "player_awards_player_id_player_profiles_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."player_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_match_stats" ADD CONSTRAINT "player_match_stats_map_id_match_maps_id_fk" FOREIGN KEY ("map_id") REFERENCES "public"."match_maps"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_match_stats" ADD CONSTRAINT "player_match_stats_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_match_stats" ADD CONSTRAINT "player_match_stats_player_id_player_profiles_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."player_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_match_stats" ADD CONSTRAINT "player_match_stats_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_profiles" ADD CONSTRAINT "player_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_profiles" ADD CONSTRAINT "player_profiles_steam_account_id_steam_accounts_id_fk" FOREIGN KEY ("steam_account_id") REFERENCES "public"."steam_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_rankings" ADD CONSTRAINT "player_rankings_tournament_id_tournaments_id_fk" FOREIGN KEY ("tournament_id") REFERENCES "public"."tournaments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_rankings" ADD CONSTRAINT "player_rankings_player_id_player_profiles_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."player_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_xp" ADD CONSTRAINT "player_xp_player_id_player_profiles_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."player_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prediction_settlements" ADD CONSTRAINT "prediction_settlements_prediction_id_predictions_id_fk" FOREIGN KEY ("prediction_id") REFERENCES "public"."predictions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prediction_settlements" ADD CONSTRAINT "prediction_settlements_transaction_id_appex_coin_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."appex_coin_transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prediction_settlements" ADD CONSTRAINT "prediction_settlements_settled_by_id_users_id_fk" FOREIGN KEY ("settled_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_tournament_id_tournaments_id_fk" FOREIGN KEY ("tournament_id") REFERENCES "public"."tournaments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_stake_transaction_id_appex_coin_transactions_id_fk" FOREIGN KEY ("stake_transaction_id") REFERENCES "public"."appex_coin_transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_tournament_id_tournaments_id_fk" FOREIGN KEY ("tournament_id") REFERENCES "public"."tournaments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_player_id_player_profiles_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."player_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_reviewed_by_id_users_id_fk" FOREIGN KEY ("reviewed_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reward_redemptions" ADD CONSTRAINT "reward_redemptions_reward_id_rewards_id_fk" FOREIGN KEY ("reward_id") REFERENCES "public"."rewards"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reward_redemptions" ADD CONSTRAINT "reward_redemptions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reward_redemptions" ADD CONSTRAINT "reward_redemptions_transaction_id_appex_coin_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."appex_coin_transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reward_redemptions" ADD CONSTRAINT "reward_redemptions_refund_transaction_id_appex_coin_transactions_id_fk" FOREIGN KEY ("refund_transaction_id") REFERENCES "public"."appex_coin_transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reward_redemptions" ADD CONSTRAINT "reward_redemptions_handled_by_id_users_id_fk" FOREIGN KEY ("handled_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permission_permissions_key_fk" FOREIGN KEY ("permission") REFERENCES "public"."permissions"("key") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "steam_verifications" ADD CONSTRAINT "steam_verifications_steam_account_id_steam_accounts_id_fk" FOREIGN KEY ("steam_account_id") REFERENCES "public"."steam_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "steam_verifications" ADD CONSTRAINT "steam_verifications_reviewer_id_users_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_invites" ADD CONSTRAINT "team_invites_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_invites" ADD CONSTRAINT "team_invites_player_id_player_profiles_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."player_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_invites" ADD CONSTRAINT "team_invites_invited_by_id_users_id_fk" FOREIGN KEY ("invited_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_player_id_player_profiles_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."player_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_rankings" ADD CONSTRAINT "team_rankings_tournament_id_tournaments_id_fk" FOREIGN KEY ("tournament_id") REFERENCES "public"."tournaments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_rankings" ADD CONSTRAINT "team_rankings_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teams" ADD CONSTRAINT "teams_tournament_id_tournaments_id_fk" FOREIGN KEY ("tournament_id") REFERENCES "public"."tournaments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teams" ADD CONSTRAINT "teams_captain_id_player_profiles_id_fk" FOREIGN KEY ("captain_id") REFERENCES "public"."player_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tournament_stages" ADD CONSTRAINT "tournament_stages_tournament_id_tournaments_id_fk" FOREIGN KEY ("tournament_id") REFERENCES "public"."tournaments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appex_coin_transactions" ADD CONSTRAINT "appex_coin_transactions_wallet_id_appex_coin_wallets_id_fk" FOREIGN KEY ("wallet_id") REFERENCES "public"."appex_coin_wallets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appex_coin_transactions" ADD CONSTRAINT "appex_coin_transactions_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "votes" ADD CONSTRAINT "votes_tournament_id_tournaments_id_fk" FOREIGN KEY ("tournament_id") REFERENCES "public"."tournaments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "votes" ADD CONSTRAINT "votes_voter_id_users_id_fk" FOREIGN KEY ("voter_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "votes" ADD CONSTRAINT "votes_player_id_player_profiles_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."player_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appex_coin_wallets" ADD CONSTRAINT "appex_coin_wallets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "xp_events" ADD CONSTRAINT "xp_events_player_id_player_profiles_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."player_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activity_created_idx" ON "activity_events" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "audit_created_idx" ON "admin_audit_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "audit_entity_idx" ON "admin_audit_logs" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE UNIQUE INDEX "map_order_idx" ON "match_maps" USING btree ("match_id","order");--> statement-breakpoint
CREATE INDEX "matches_tournament_idx" ON "matches" USING btree ("tournament_id");--> statement-breakpoint
CREATE INDEX "matches_stage_idx" ON "matches" USING btree ("stage_id");--> statement-breakpoint
CREATE INDEX "notif_user_idx" ON "notifications" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "award_rank_idx" ON "player_awards" USING btree ("tournament_id","award_key","rank");--> statement-breakpoint
CREATE INDEX "pms_player_idx" ON "player_match_stats" USING btree ("player_id");--> statement-breakpoint
CREATE INDEX "pms_match_idx" ON "player_match_stats" USING btree ("match_id");--> statement-breakpoint
CREATE UNIQUE INDEX "player_nick_lower_idx" ON "player_profiles" USING btree (lower("nickname"));--> statement-breakpoint
CREATE UNIQUE INDEX "player_email_lower_idx" ON "player_profiles" USING btree (lower("email"));--> statement-breakpoint
CREATE UNIQUE INDEX "player_rank_idx" ON "player_rankings" USING btree ("tournament_id","player_id");--> statement-breakpoint
CREATE UNIQUE INDEX "one_prediction_per_market" ON "predictions" USING btree ("user_id","tournament_id",coalesce("match_id", ''),"market","map_order");--> statement-breakpoint
CREATE INDEX "pred_match_idx" ON "predictions" USING btree ("match_id");--> statement-breakpoint
CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "steam_ver_acc_idx" ON "steam_verifications" USING btree ("steam_account_id");--> statement-breakpoint
CREATE INDEX "sync_created_idx" ON "integration_sync_logs" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "one_pending_invite" ON "team_invites" USING btree ("team_id","player_id") WHERE "team_invites"."status" = 'PENDING';--> statement-breakpoint
CREATE UNIQUE INDEX "one_active_team_per_player" ON "team_members" USING btree ("player_id") WHERE "team_members"."active";--> statement-breakpoint
CREATE INDEX "team_members_team_idx" ON "team_members" USING btree ("team_id");--> statement-breakpoint
CREATE UNIQUE INDEX "team_rank_idx" ON "team_rankings" USING btree ("tournament_id","team_id");--> statement-breakpoint
CREATE UNIQUE INDEX "team_name_lower_idx" ON "teams" USING btree ("tournament_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "stage_order_idx" ON "tournament_stages" USING btree ("tournament_id","order");--> statement-breakpoint
CREATE INDEX "tx_wallet_idx" ON "appex_coin_transactions" USING btree ("wallet_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "one_vote_per_user" ON "votes" USING btree ("tournament_id","voter_id");