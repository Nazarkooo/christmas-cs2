// Prize pool section (server wrapper) → renders the live power cell with the real numbers.
import type { PrizePool } from '@/server/prizepool';
import { PowerCell } from './power-cell';

export function PrizePoolCard({ pool, lang, className }: { pool: PrizePool; lang: 'uk' | 'en'; className?: string }) {
  if (!pool.enabled) return null;
  return <PowerCell initial={pool} lang={lang} className={className} />;
}
