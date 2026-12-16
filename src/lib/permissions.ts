// Granular permissions and the default role matrix. Enforced server-side in every admin route.
export const PERMISSIONS = {
  'admin.access': 'Open the admin dashboard',
  'players.view': 'View all players and registrations',
  'players.manage': 'Create, edit, approve, reject and suspend players',
  'players.reset_password': 'Reset player passwords',
  'steam.verify': 'Run and manually decide Steam verification',
  'teams.manage': 'Create, edit, approve, disqualify teams and manage rosters',
  'tournament.manage': 'Configure tournament, generate pairings and brackets, schedule matches',
  'matches.results': 'Enter, confirm and correct match results',
  'stats.manage': 'Import FastCup data, correct statistics, configure awards, approve MVPs',
  'economy.view': 'View balances and the transaction ledger',
  'economy.adjust': 'Add or deduct AppexCoins with a reason',
  'economy.configure': 'Configure starting balance, stake limits, odds margin, pause predictions',
  'rewards.manage': 'Create and edit rewards, prices and stock',
  'rewards.fulfil': 'Approve, reject and deliver reward redemptions',
  'settings.manage': 'Edit branding, music, snowfall, feature toggles, notifications',
  'roles.manage': 'Assign roles to users',
  'audit.view': 'View the audit log and integration sync history',
} as const;

export type Permission = keyof typeof PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

export const ROLES: Record<string, { name: string; description: string; permissions: Permission[] }> = {
  SUPER_ADMIN: { name: 'Super Admin', description: 'Full control of the platform', permissions: ALL_PERMISSIONS },
  TOURNAMENT_ADMIN: {
    name: 'Tournament Admin', description: 'Runs registrations, teams, brackets and results',
    permissions: ['admin.access', 'players.view', 'players.manage', 'steam.verify', 'teams.manage', 'tournament.manage', 'matches.results', 'audit.view'],
  },
  STATS_MANAGER: {
    name: 'Statistics Manager', description: 'Imports FastCup data and maintains statistics and awards',
    permissions: ['admin.access', 'players.view', 'matches.results', 'stats.manage', 'audit.view'],
  },
  ECONOMY_MANAGER: {
    name: 'Economy Manager', description: 'Manages AppexCoins, predictions and the rewards shop',
    permissions: ['admin.access', 'players.view', 'economy.view', 'economy.adjust', 'economy.configure', 'rewards.manage', 'rewards.fulfil', 'audit.view'],
  },
  MODERATOR: {
    name: 'Moderator', description: 'Reviews registrations and Steam profiles',
    permissions: ['admin.access', 'players.view', 'steam.verify'],
  },
  PLAYER: { name: 'Player', description: 'Tournament participant', permissions: [] },
  SPECTATOR: { name: 'Spectator', description: 'Fan: predictions and rewards, no matches', permissions: [] },
};
