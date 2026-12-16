// Appexoft Christmas CS2 League — database schema (PostgreSQL, Drizzle ORM).
// Business-critical invariants are also enforced in SQL (see drizzle/0001_invariants.sql):
// non-negative wallet balances, immutable ledger and audit rows, one active team per player.
import { relations, sql } from 'drizzle-orm';
import {
  boolean, check, index, integer, jsonb, numeric, pgEnum, pgTable, primaryKey, real, text, timestamp, uniqueIndex,
} from 'drizzle-orm/pg-core';

const id = () => text('id').primaryKey().default(sql`gen_random_uuid()::text`);
const created = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updated = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();
const ts = (name: string) => timestamp(name, { withTimezone: true });

// ---------- Enums ----------
export const userStatus = pgEnum('user_status', ['PENDING_ACTIVATION', 'ACTIVE', 'SUSPENDED']);
export const tokenType = pgEnum('token_type', ['ACTIVATION', 'PASSWORD_RESET']);
export const steamStatus = pgEnum('steam_status', ['UNVERIFIED', 'VERIFIED', 'PENDING_MANUAL_REVIEW', 'REJECTED']);
export const steamVisibility = pgEnum('steam_visibility', ['PUBLIC', 'PRIVATE', 'FRIENDS_ONLY', 'UNKNOWN']);
export const registrationType = pgEnum('registration_type', ['SOLO', 'TEAM']);
export const reviewStatus = pgEnum('review_status', ['PENDING', 'APPROVED', 'REJECTED']);
export const teamStatus = pgEnum('team_status', ['PENDING', 'APPROVED', 'REJECTED', 'DISQUALIFIED']);
export const memberRole = pgEnum('member_role', ['STARTER', 'SUBSTITUTE']);
export const tournamentStatus = pgEnum('tournament_status', ['DRAFT', 'REGISTRATION', 'ONGOING', 'COMPLETED']);
export const tournamentFormat = pgEnum('tournament_format', ['SWISS_PLAYOFFS', 'ROUND_ROBIN_PLAYOFFS', 'ROUND_ROBIN', 'PLAYOFFS', 'GROUPS_PLAYOFFS']);
export const stageType = pgEnum('stage_type', ['SWISS', 'ROUND_ROBIN', 'PLAYOFF']);
export const stageStatus = pgEnum('stage_status', ['PENDING', 'ACTIVE', 'COMPLETED']);
export const matchStatus = pgEnum('match_status', ['UPCOMING', 'LIVE', 'COMPLETED', 'POSTPONED', 'CANCELLED']);
export const mapSource = pgEnum('map_source', ['FASTCUP', 'MANUAL', 'FORFEIT']);
export const txCategory = pgEnum('tx_category', [
  'WELCOME_BONUS', 'PREDICTION_STAKE', 'PREDICTION_PAYOUT', 'PREDICTION_REFUND',
  'REWARD_REDEMPTION', 'REWARD_REFUND', 'ADMIN_ADJUSTMENT', 'CHALLENGE_REWARD', 'DONATION_BONUS',
]);
export const predictionMarket = pgEnum('prediction_market', ['MATCH_WINNER', 'EXACT_SCORE', 'MAP_WINNER', 'CHAMPION', 'PROP']);
export const predictionStatus = pgEnum('prediction_status', ['OPEN', 'WON', 'LOST', 'REFUNDED']);
export const redemptionStatus = pgEnum('redemption_status', ['PENDING', 'APPROVED', 'REJECTED', 'PROCESSING', 'DELIVERED']);
export const syncProvider = pgEnum('sync_provider', ['STEAM', 'FASTCUP', 'EMAIL']);
export const syncStatus = pgEnum('sync_status', ['SUCCESS', 'ERROR', 'DUPLICATE', 'SKIPPED']);

// ---------- Identity & access ----------
export const users = pgTable('users', {
  id: id(),
  username: text('username').notNull().unique(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash'),
  mustChangePassword: boolean('must_change_password').notNull().default(true),
  status: userStatus('status').notNull().default('PENDING_ACTIVATION'),
  lang: text('lang').notNull().default('uk'),
  spectator: boolean('spectator').notNull().default(false), // registered as a spectator (no player profile)
  telegram: text('telegram'),                                // spectator's Telegram username for contact
  displayName: text('display_name'),                          // spectator's full name, to match donation comments
  lastLoginAt: ts('last_login_at'),
  createdAt: created(),
  updatedAt: updated(),
});

export const roles = pgTable('roles', {
  id: id(),
  key: text('key').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  isSystem: boolean('is_system').notNull().default(true),
});

export const permissions = pgTable('permissions', {
  key: text('key').primaryKey(),
  description: text('description').notNull(),
});

export const rolePermissions = pgTable('role_permissions', {
  roleId: text('role_id').notNull().references(() => roles.id, { onDelete: 'cascade' }),
  permission: text('permission').notNull().references(() => permissions.key, { onDelete: 'cascade' }),
}, (t) => [primaryKey({ columns: [t.roleId, t.permission] })]);

export const userRoles = pgTable('user_roles', {
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  roleId: text('role_id').notNull().references(() => roles.id, { onDelete: 'cascade' }),
}, (t) => [primaryKey({ columns: [t.userId, t.roleId] })]);

export const sessions = pgTable('sessions', {
  id: id(),
  tokenHash: text('token_hash').notNull().unique(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: ts('expires_at').notNull(),
  ip: text('ip'),
  userAgent: text('user_agent'),
  createdAt: created(),
}, (t) => [index('sessions_user_idx').on(t.userId)]);

export const authTokens = pgTable('auth_tokens', {
  id: id(),
  tokenHash: text('token_hash').notNull().unique(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  type: tokenType('type').notNull(),
  expiresAt: ts('expires_at').notNull(),
  usedAt: ts('used_at'),
  createdAt: created(),
});

export const rateLimits = pgTable('rate_limits', {
  key: text('key').primaryKey(),
  windowStart: ts('window_start').notNull(),
  count: integer('count').notNull().default(0),
});

// ---------- Players, Steam, teams, registrations ----------
export const steamAccounts = pgTable('steam_accounts', {
  id: id(),
  steamId64: text('steam_id64').unique(),
  profileUrl: text('profile_url').notNull(),
  personaName: text('persona_name'),
  avatarUrl: text('avatar_url'),
  visibility: steamVisibility('visibility').notNull().default('UNKNOWN'),
  cs2Minutes: integer('cs2_minutes'),
  status: steamStatus('status').notNull().default('UNVERIFIED'),
  statusReason: text('status_reason'),
  lastCheckedAt: ts('last_checked_at'),
  createdAt: created(),
});

export const steamVerifications = pgTable('steam_verifications', {
  id: id(),
  steamAccountId: text('steam_account_id').notNull().references(() => steamAccounts.id, { onDelete: 'cascade' }),
  status: steamStatus('status').notNull(),
  source: text('source').notNull(), // AUTO | MANUAL
  visibility: steamVisibility('visibility').notNull().default('UNKNOWN'),
  cs2Minutes: integer('cs2_minutes'),
  message: text('message').notNull(),
  reviewerId: text('reviewer_id').references(() => users.id),
  createdAt: created(),
}, (t) => [index('steam_ver_acc_idx').on(t.steamAccountId)]);

export const playerProfiles = pgTable('player_profiles', {
  id: id(),
  userId: text('user_id').unique().references(() => users.id, { onDelete: 'set null' }),
  fullName: text('full_name').notNull(),
  nickname: text('nickname').notNull(),
  email: text('email').notNull(),
  avatarUrl: text('avatar_url'),
  steamAccountId: text('steam_account_id').unique().references(() => steamAccounts.id),
  fastcupIds: text('fastcup_ids').array().notNull().default(sql`'{}'::text[]`),
  freeAgent: boolean('free_agent').notNull().default(false),
  approved: boolean('approved').notNull().default(false),
  discord: text('discord'), // Discord username, required for new registrations
  telegram: text('telegram'), // Telegram username for contact, required for new registrations
  entryFeePaid: boolean('entry_fee_paid').notNull().default(false),
  entryFeePaidAt: timestamp('entry_fee_paid_at', { withTimezone: true }),
  createdAt: created(),
}, (t) => [uniqueIndex('player_nick_lower_idx').on(sql`lower(${t.nickname})`), uniqueIndex('player_email_lower_idx').on(sql`lower(${t.email})`)]);

export const teams = pgTable('teams', {
  id: id(),
  tournamentId: text('tournament_id').notNull().references(() => tournaments.id),
  name: text('name').notNull(),
  tag: text('tag').notNull(),
  logoUrl: text('logo_url'),
  captainId: text('captain_id').references(() => playerProfiles.id),
  status: teamStatus('status').notNull().default('PENDING'),
  seed: integer('seed'),
  groupLabel: text('group_label'),
  createdAt: created(),
}, (t) => [uniqueIndex('team_name_lower_idx').on(t.tournamentId, sql`lower(${t.name})`)]);

export const teamMembers = pgTable('team_members', {
  id: id(),
  teamId: text('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
  playerId: text('player_id').notNull().references(() => playerProfiles.id),
  role: memberRole('role').notNull().default('STARTER'),
  active: boolean('active').notNull().default(true),
  joinedAt: created(),
  leftAt: ts('left_at'),
}, (t) => [
  uniqueIndex('one_active_team_per_player').on(t.playerId).where(sql`${t.active}`),
  index('team_members_team_idx').on(t.teamId),
]);

export const teamInvites = pgTable('team_invites', {
  id: id(),
  teamId: text('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
  playerId: text('player_id').notNull().references(() => playerProfiles.id, { onDelete: 'cascade' }),
  invitedById: text('invited_by_id').references(() => users.id),
  status: text('status').notNull().default('PENDING'), // PENDING | ACCEPTED | DECLINED | CANCELLED
  createdAt: created(),
}, (t) => [uniqueIndex('one_pending_invite').on(t.teamId, t.playerId).where(sql`${t.status} = 'PENDING'`)]);

export const registrations = pgTable('registrations', {
  id: id(),
  tournamentId: text('tournament_id').notNull().references(() => tournaments.id),
  type: registrationType('type').notNull(),
  status: reviewStatus('status').notNull().default('PENDING'),
  playerId: text('player_id').references(() => playerProfiles.id),
  teamId: text('team_id').references(() => teams.id),
  contactEmail: text('contact_email').notNull(),
  reviewedById: text('reviewed_by_id').references(() => users.id),
  reviewedAt: ts('reviewed_at'),
  reason: text('reason'),
  createdAt: created(),
});

// ---------- Tournament ----------
export const tournaments = pgTable('tournaments', {
  id: id(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  edition: integer('edition').notNull(),
  status: tournamentStatus('status').notNull().default('REGISTRATION'),
  format: tournamentFormat('format').notNull().default('SWISS_PLAYOFFS'),
  isCurrent: boolean('is_current').notNull().default(true),
  settings: jsonb('settings').$type<TournamentSettings>().notNull(),
  registrationDeadline: ts('registration_deadline'),
  startAt: ts('start_at'),
  playoffsAt: ts('playoffs_at'),
  finalAt: ts('final_at'),
  championTeamId: text('champion_team_id'),
  runnerUpTeamId: text('runner_up_team_id'),
  thirdTeamId: text('third_team_id'),
  completedAt: ts('completed_at'),
  createdAt: created(),
});

export type TournamentSettings = {
  teamCount: number;
  teamSize: number;
  swissRounds: number;
  swissWinsToQualify: number;
  swissLossesToEliminate: number;
  qualificationSlots: number;
  groupBo: number;          // Swiss / round robin match format
  decidingBo: number;       // Swiss qualification/elimination matches
  playoffBo: number;
  finalBo: number;
  thirdPlaceMatch: boolean;
  mapPool: string[];
};

export const tournamentStages = pgTable('tournament_stages', {
  id: id(),
  tournamentId: text('tournament_id').notNull().references(() => tournaments.id, { onDelete: 'cascade' }),
  type: stageType('type').notNull(),
  order: integer('order').notNull(),
  status: stageStatus('status').notNull().default('PENDING'),
  name: text('name').notNull(),
  createdAt: created(),
}, (t) => [uniqueIndex('stage_order_idx').on(t.tournamentId, t.order)]);

export const matches = pgTable('matches', {
  id: id(),
  tournamentId: text('tournament_id').notNull().references(() => tournaments.id, { onDelete: 'cascade' }),
  stageId: text('stage_id').notNull().references(() => tournamentStages.id, { onDelete: 'cascade' }),
  round: integer('round').notNull(),
  slot: integer('slot').notNull().default(0),
  label: text('label'),
  teamAId: text('team_a_id').references(() => teams.id),
  teamBId: text('team_b_id').references(() => teams.id),
  bo: integer('bo').notNull().default(1),
  status: matchStatus('status').notNull().default('UPCOMING'),
  scheduledAt: ts('scheduled_at'),
  startedAt: ts('started_at'),
  completedAt: ts('completed_at'),
  mapsA: integer('maps_a').notNull().default(0),
  mapsB: integer('maps_b').notNull().default(0),
  winnerId: text('winner_id').references(() => teams.id),
  isForfeit: boolean('is_forfeit').notNull().default(false),
  mvpPlayerId: text('mvp_player_id').references(() => playerProfiles.id),
  mvpApproved: boolean('mvp_approved').notNull().default(false),
  predictionsOpen: boolean('predictions_open').notNull().default(true),
  nextMatchId: text('next_match_id'),
  nextSlot: text('next_slot'), // 'A' | 'B'
  loserNextMatchId: text('loser_next_match_id'),
  loserNextSlot: text('loser_next_slot'),
  preMatchProbA: real('pre_match_prob_a'),
  isFinal: boolean('is_final').notNull().default(false),
  isThirdPlace: boolean('is_third_place').notNull().default(false),
  lobbyUrl: text('lobby_url'),
  live: jsonb('live').$type<LiveState>(),                     // in-play score (FastCup poll or admin) for live betting
  notes: text('notes'),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [index('matches_tournament_idx').on(t.tournamentId), index('matches_stage_idx').on(t.stageId)]);

export const matchMaps = pgTable('match_maps', {
  id: id(),
  matchId: text('match_id').notNull().references(() => matches.id, { onDelete: 'cascade' }),
  order: integer('order').notNull(),
  mapName: text('map_name').notNull(),
  scoreA: integer('score_a').notNull(),
  scoreB: integer('score_b').notNull(),
  source: mapSource('source').notNull(),
  fastcupKey: text('fastcup_key').unique(),
  fastcupUrl: text('fastcup_url'),
  rounds: jsonb('rounds').$type<RoundRecord[]>().notNull().default([]),
  // Fun-bet events on the map (null = unknown yet): knife kills, Zeus kills, deaths in fire (molotov/incendiary).
  knifeKills: integer('knife_kills'),
  zeusKills: integer('zeus_kills'),
  fireKills: integer('fire_kills'),
  createdAt: created(),
}, (t) => [uniqueIndex('map_order_idx').on(t.matchId, t.order)]);

export type RoundRecord = { n: number; winner: 'A' | 'B'; sideA: 'CT' | 'T'; reason: string; killsA: string[]; killsB: string[] };

export const matchResults = pgTable('match_results', {
  id: id(),
  matchId: text('match_id').notNull().unique().references(() => matches.id, { onDelete: 'cascade' }),
  winnerId: text('winner_id').notNull().references(() => teams.id),
  mapsA: integer('maps_a').notNull(),
  mapsB: integer('maps_b').notNull(),
  roundsA: integer('rounds_a').notNull(),
  roundsB: integer('rounds_b').notNull(),
  isForfeit: boolean('is_forfeit').notNull().default(false),
  confirmedById: text('confirmed_by_id').references(() => users.id),
  confirmedAt: created(),
});

export const playerMatchStats = pgTable('player_match_stats', {
  id: id(),
  mapId: text('map_id').notNull().references(() => matchMaps.id, { onDelete: 'cascade' }),
  matchId: text('match_id').notNull().references(() => matches.id, { onDelete: 'cascade' }),
  playerId: text('player_id').references(() => playerProfiles.id),
  teamId: text('team_id').references(() => teams.id),
  side: text('side').notNull(), // A | B
  sourceNick: text('source_nick').notNull(),
  fastcupProfileId: text('fastcup_profile_id'),
  isSubstitute: boolean('is_substitute').notNull().default(false),
  rounds: integer('rounds').notNull(),
  kills: integer('kills').notNull(),
  deaths: integer('deaths').notNull(),
  assists: integer('assists').notNull(),
  adr: real('adr').notNull(),
  hsPct: real('hs_pct').notNull(),
  firstKills: integer('first_kills'),
  firstDeaths: integer('first_deaths'),
  clutchesWon: integer('clutches_won'),
  multiKills: integer('multi_kills').array(), // [5K, 4K, 3K, 2K, 1K]
  pistolRoundKills: integer('pistol_round_kills'),
  awpKills: integer('awp_kills'),
  rifleKills: integer('rifle_kills'),
  pistolKills: integer('pistol_kills'),
  utilityDamage: integer('utility_damage'),
  rating: real('rating').notNull(),
  manuallyCorrected: boolean('manually_corrected').notNull().default(false),
}, (t) => [index('pms_player_idx').on(t.playerId), index('pms_match_idx').on(t.matchId)]);

export const playerAwards = pgTable('player_awards', {
  id: id(),
  tournamentId: text('tournament_id').notNull().references(() => tournaments.id, { onDelete: 'cascade' }),
  awardKey: text('award_key').notNull(),
  playerId: text('player_id').notNull().references(() => playerProfiles.id),
  rank: integer('rank').notNull(),
  value: text('value').notNull(),
  computedAt: created(),
}, (t) => [uniqueIndex('award_rank_idx').on(t.tournamentId, t.awardKey, t.rank)]);

// ---------- Gamification ----------
export const achievements = pgTable('achievements', {
  id: id(),
  key: text('key').notNull().unique(),
  nameEn: text('name_en').notNull(),
  nameUk: text('name_uk').notNull(),
  descEn: text('desc_en').notNull(),
  descUk: text('desc_uk').notNull(),
  rarity: text('rarity').notNull().default('COMMON'), // COMMON | RARE | EPIC | LEGENDARY
  xp: integer('xp').notNull().default(50),
  metric: text('metric').notNull(),
  threshold: real('threshold').notNull(),
  hidden: boolean('hidden').notNull().default(false),
  christmas: boolean('christmas').notNull().default(false),
  active: boolean('active').notNull().default(true),
});

export const playerAchievements = pgTable('player_achievements', {
  playerId: text('player_id').notNull().references(() => playerProfiles.id, { onDelete: 'cascade' }),
  achievementId: text('achievement_id').notNull().references(() => achievements.id, { onDelete: 'cascade' }),
  unlockedAt: created(),
}, (t) => [primaryKey({ columns: [t.playerId, t.achievementId] })]);

export const playerXp = pgTable('player_xp', {
  playerId: text('player_id').primaryKey().references(() => playerProfiles.id, { onDelete: 'cascade' }),
  xp: integer('xp').notNull().default(0),
  level: integer('level').notNull().default(1),
  updatedAt: updated(),
});

export const xpEvents = pgTable('xp_events', {
  id: id(),
  playerId: text('player_id').notNull().references(() => playerProfiles.id, { onDelete: 'cascade' }),
  amount: integer('amount').notNull(),
  reason: text('reason').notNull(),
  sourceKey: text('source_key').notNull().unique(),
  createdAt: created(),
});

// ---------- AppexCoins ----------
export const wallets = pgTable('appex_coin_wallets', {
  id: id(),
  userId: text('user_id').notNull().unique().references(() => users.id, { onDelete: 'cascade' }),
  balance: integer('balance').notNull().default(0),
  totalEarned: integer('total_earned').notNull().default(0),
  totalSpent: integer('total_spent').notNull().default(0),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [check('wallet_balance_non_negative', sql`${t.balance} >= 0`)]);

export const transactions = pgTable('appex_coin_transactions', {
  id: id(),
  walletId: text('wallet_id').notNull().references(() => wallets.id),
  amount: integer('amount').notNull(),
  balanceAfter: integer('balance_after').notNull(),
  category: txCategory('category').notNull(),
  reason: text('reason').notNull(),
  refType: text('ref_type'),
  refId: text('ref_id'),
  idempotencyKey: text('idempotency_key').notNull().unique(),
  actorId: text('actor_id').references(() => users.id),
  createdAt: created(),
}, (t) => [index('tx_wallet_idx').on(t.walletId, t.createdAt), check('tx_amount_non_zero', sql`${t.amount} <> 0`)]);

// Live score of a match in play. maps[i] = rounds of map i+1 from team A's / team B's point of view.
export type LiveState = {
  url: string | null;                 // FastCup match link that is polled
  maps: { a: number; b: number; finished: boolean; name?: string | null }[];
  source: 'FASTCUP' | 'ADMIN';
  paused?: boolean;                   // organisers can stop live bets at any time
  updatedAt: string;                  // last time the score changed or was confirmed
  fetchedAt?: string | null;          // last successful FastCup read
  pollingAt?: string | null;          // last poll attempt (throttle)
  error?: string | null;
};

export const predictions = pgTable('predictions', {
  id: id(),
  userId: text('user_id').notNull().references(() => users.id),
  tournamentId: text('tournament_id').notNull().references(() => tournaments.id),
  matchId: text('match_id').references(() => matches.id),
  market: predictionMarket('market').notNull(),
  mapOrder: integer('map_order').notNull().default(0),
  selection: text('selection').notNull(),
  propId: text('prop_id'),
  odds: numeric('odds', { precision: 6, scale: 2 }).notNull(),
  stake: integer('stake').notNull(),
  potentialPayout: integer('potential_payout').notNull(),
  live: boolean('live').notNull().default(false),             // placed while the match was in play
  status: predictionStatus('status').notNull().default('OPEN'),
  stakeTransactionId: text('stake_transaction_id').references(() => transactions.id),
  createdAt: created(),
}, (t) => [
  // One pre-match and one live prediction per market.
  uniqueIndex('one_prediction_per_market_v3').on(t.userId, t.tournamentId, sql`coalesce(${t.matchId}, '')`, t.market, t.mapOrder, sql`coalesce(${t.propId}, '')`, t.live),
  index('pred_match_idx').on(t.matchId),
  check('pred_stake_positive', sql`${t.stake} > 0`),
]);

// Fun "bookmaker" markets on a match (knife kill, Zeus kill, burned in a molotov…). Yes/No with fixed odds.
// Rules with data (ace, overtime, 16+ kills) settle automatically; the rest are settled by an admin.
export const matchProps = pgTable('match_props', {
  id: id(),
  matchId: text('match_id').notNull().references(() => matches.id, { onDelete: 'cascade' }),
  key: text('key').notNull(),
  titleEn: text('title_en').notNull(),
  titleUk: text('title_uk').notNull(),
  oddsYes: numeric('odds_yes', { precision: 6, scale: 2 }).notNull(),
  oddsNo: numeric('odds_no', { precision: 6, scale: 2 }).notNull(),
  auto: text('auto'), // ace | overtime | bigfrag | null (manual)
  result: text('result'), // YES | NO | VOID
  settledAt: ts('settled_at'),
  createdAt: created(),
}, (t) => [uniqueIndex('match_prop_key_idx').on(t.matchId, t.key)]);

// Express (accumulator) bets: 2–6 selections from different matches; wins only if every leg wins (void legs count as 1.00).
export const expressBets = pgTable('express_bets', {
  id: id(),
  userId: text('user_id').notNull().references(() => users.id),
  tournamentId: text('tournament_id').notNull().references(() => tournaments.id),
  stake: integer('stake').notNull(),
  odds: numeric('odds', { precision: 10, scale: 2 }).notNull(),
  potentialPayout: integer('potential_payout').notNull(),
  status: predictionStatus('status').notNull().default('OPEN'),
  payout: integer('payout'),
  stakeTransactionId: text('stake_transaction_id').references(() => transactions.id),
  createdAt: created(),
  settledAt: timestamp('settled_at', { withTimezone: true }),
}, (t) => [index('express_user_idx').on(t.userId), check('express_stake_positive', sql`${t.stake} > 0`)]);

export const expressLegs = pgTable('express_legs', {
  id: id(),
  expressId: text('express_id').notNull().references(() => expressBets.id, { onDelete: 'cascade' }),
  matchId: text('match_id').notNull().references(() => matches.id),
  market: predictionMarket('market').notNull(),
  mapOrder: integer('map_order').notNull().default(0),
  propId: text('prop_id').references(() => matchProps.id),
  selection: text('selection').notNull(),
  odds: numeric('odds', { precision: 6, scale: 2 }).notNull(),
  title: text('title').notNull(),   // snapshot for display, e.g. "PortuGays – Snow Patrol · Переможець матчу"
  pick: text('pick').notNull(),     // e.g. "PortuGays" or "Так"
  status: text('status').notNull().default('OPEN'), // OPEN | WON | LOST | VOID
}, (t) => [uniqueIndex('express_one_leg_per_match').on(t.expressId, t.matchId), index('express_leg_match_idx').on(t.matchId), check('express_leg_status', sql`${t.status} in ('OPEN','WON','LOST','VOID')`)]);

// Donations recorded by organisers from the monobank jars. Every hryvnia gives `coinsPerUah` AppexCoins.
// PLAYER money goes to the prize pool, SPECTATOR money goes to charity.
export const donations = pgTable('donations', {
  id: id(),
  kind: text('kind').notNull(), // PLAYER | SPECTATOR
  userId: text('user_id').references(() => users.id),
  playerId: text('player_id').references(() => playerProfiles.id),
  amount: integer('amount').notNull(), // UAH
  note: text('note'),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: created(),
}, (t) => [index('donation_user_idx').on(t.userId), index('donation_player_idx').on(t.playerId),
  check('donation_amount_positive', sql`${t.amount} > 0`), check('donation_kind', sql`${t.kind} in ('PLAYER','SPECTATOR')`),
  check('donation_owner', sql`${t.userId} is not null or ${t.playerId} is not null`)]);

export const predictionSettlements = pgTable('prediction_settlements', {
  id: id(),
  predictionId: text('prediction_id').notNull().unique().references(() => predictions.id),
  outcome: predictionStatus('outcome').notNull(),
  payout: integer('payout').notNull(),
  transactionId: text('transaction_id').references(() => transactions.id),
  settledById: text('settled_by_id').references(() => users.id),
  note: text('note'),
  settledAt: created(),
});

export const rewards = pgTable('rewards', {
  id: id(),
  slug: text('slug').notNull().unique(),
  nameEn: text('name_en').notNull(),
  nameUk: text('name_uk').notNull(),
  descEn: text('desc_en').notNull(),
  descUk: text('desc_uk').notNull(),
  price: integer('price').notNull(),
  stock: integer('stock'), // null = unlimited
  imageUrl: text('image_url'),
  category: text('category').notNull().default('MERCH'),
  requiresApproval: boolean('requires_approval').notNull().default(true),
  christmasExclusive: boolean('christmas_exclusive').notNull().default(false),
  requiredAchievementKey: text('required_achievement_key'),
  minLevel: integer('min_level'),
  maxPerUser: integer('max_per_user'),
  active: boolean('active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: created(),
}, (t) => [check('reward_price_positive', sql`${t.price} > 0`), check('reward_stock_non_negative', sql`${t.stock} is null or ${t.stock} >= 0`)]);

export const rewardRedemptions = pgTable('reward_redemptions', {
  id: id(),
  rewardId: text('reward_id').notNull().references(() => rewards.id),
  userId: text('user_id').notNull().references(() => users.id),
  price: integer('price').notNull(),
  status: redemptionStatus('status').notNull().default('PENDING'),
  transactionId: text('transaction_id').references(() => transactions.id),
  refundTransactionId: text('refund_transaction_id').references(() => transactions.id),
  note: text('note'),
  handledById: text('handled_by_id').references(() => users.id),
  createdAt: created(),
  updatedAt: updated(),
});

// ---------- Community ----------
export const votes = pgTable('votes', {
  id: id(),
  tournamentId: text('tournament_id').notNull().references(() => tournaments.id),
  voterId: text('voter_id').notNull().references(() => users.id),
  playerId: text('player_id').notNull().references(() => playerProfiles.id),
  createdAt: created(),
}, (t) => [uniqueIndex('one_vote_per_user').on(t.tournamentId, t.voterId)]);

export const notifications = pgTable('notifications', {
  id: id(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  title: text('title').notNull(),
  body: text('body').notNull().default(''),
  link: text('link'),
  readAt: ts('read_at'),
  createdAt: created(),
}, (t) => [index('notif_user_idx').on(t.userId, t.createdAt)]);

export const activityEvents = pgTable('activity_events', {
  id: id(),
  tournamentId: text('tournament_id'),
  type: text('type').notNull(),
  message: text('message').notNull(),
  messageUk: text('message_uk').notNull(),
  link: text('link'),
  createdAt: created(),
}, (t) => [index('activity_created_idx').on(t.createdAt)]);

// ---------- Ops ----------
export const auditLogs = pgTable('admin_audit_logs', {
  id: id(),
  actorId: text('actor_id').references(() => users.id),
  actorName: text('actor_name').notNull(),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id'),
  before: jsonb('before'),
  after: jsonb('after'),
  reason: text('reason'),
  ip: text('ip'),
  createdAt: created(),
}, (t) => [index('audit_created_idx').on(t.createdAt), index('audit_entity_idx').on(t.entityType, t.entityId)]);

export const syncLogs = pgTable('integration_sync_logs', {
  id: id(),
  provider: syncProvider('provider').notNull(),
  action: text('action').notNull(),
  status: syncStatus('status').notNull(),
  matchId: text('match_id'),
  externalId: text('external_id'),
  message: text('message').notNull(),
  actorId: text('actor_id'),
  createdAt: created(),
}, (t) => [index('sync_created_idx').on(t.createdAt)]);

export const teamRankings = pgTable('team_rankings', {
  id: id(),
  tournamentId: text('tournament_id').notNull().references(() => tournaments.id, { onDelete: 'cascade' }),
  teamId: text('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
  position: integer('position').notNull(),
  previousPosition: integer('previous_position'),
  score: real('score').notNull(),
  computedAt: created(),
}, (t) => [uniqueIndex('team_rank_idx').on(t.tournamentId, t.teamId)]);

export const playerRankings = pgTable('player_rankings', {
  id: id(),
  tournamentId: text('tournament_id').notNull().references(() => tournaments.id, { onDelete: 'cascade' }),
  playerId: text('player_id').notNull().references(() => playerProfiles.id, { onDelete: 'cascade' }),
  position: integer('position').notNull(),
  previousPosition: integer('previous_position'),
  score: real('score').notNull(),
  computedAt: created(),
}, (t) => [uniqueIndex('player_rank_idx').on(t.tournamentId, t.playerId)]);

export const settings = pgTable('settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: updated(),
});

// ---------- Relations (for relational queries) ----------
export const usersRelations = relations(users, ({ one, many }) => ({
  wallet: one(wallets, { fields: [users.id], references: [wallets.userId] }),
  player: one(playerProfiles, { fields: [users.id], references: [playerProfiles.userId] }),
  userRoles: many(userRoles),
}));
export const userRolesRelations = relations(userRoles, ({ one }) => ({
  user: one(users, { fields: [userRoles.userId], references: [users.id] }),
  role: one(roles, { fields: [userRoles.roleId], references: [roles.id] }),
}));
export const playerRelations = relations(playerProfiles, ({ one, many }) => ({
  user: one(users, { fields: [playerProfiles.userId], references: [users.id] }),
  steam: one(steamAccounts, { fields: [playerProfiles.steamAccountId], references: [steamAccounts.id] }),
  memberships: many(teamMembers),
}));
export const teamRelations = relations(teams, ({ many, one }) => ({
  members: many(teamMembers),
  captain: one(playerProfiles, { fields: [teams.captainId], references: [playerProfiles.id] }),
}));
export const memberRelations = relations(teamMembers, ({ one }) => ({
  team: one(teams, { fields: [teamMembers.teamId], references: [teams.id] }),
  player: one(playerProfiles, { fields: [teamMembers.playerId], references: [playerProfiles.id] }),
}));
export const steamRelations = relations(steamAccounts, ({ many }) => ({ verifications: many(steamVerifications) }));
export const steamVerRelations = relations(steamVerifications, ({ one }) => ({
  account: one(steamAccounts, { fields: [steamVerifications.steamAccountId], references: [steamAccounts.id] }),
}));
