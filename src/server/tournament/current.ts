import { desc, eq } from 'drizzle-orm';
import { db, schema, type Executor } from '@/db';
import { fail } from '../errors';

export async function getCurrentTournament(ex: Executor = db) {
  const [t] = await ex.select().from(schema.tournaments).where(eq(schema.tournaments.isCurrent, true)).orderBy(desc(schema.tournaments.createdAt)).limit(1);
  return t || null;
}

export async function requireCurrentTournament(ex: Executor = db) {
  const t = await getCurrentTournament(ex);
  if (!t) fail(404, 'no_tournament');
  return t!;
}

export const DEFAULT_SETTINGS = {
  teamCount: 6, teamSize: 5, swissRounds: 3, swissWinsToQualify: 2, swissLossesToEliminate: 2, qualificationSlots: 4,
  groupBo: 1, decidingBo: 3, playoffBo: 3, finalBo: 3, thirdPlaceMatch: true,
  mapPool: ['Mirage', 'Inferno', 'Dust II', 'Nuke', 'Ancient', 'Anubis', 'Overpass'],
};
