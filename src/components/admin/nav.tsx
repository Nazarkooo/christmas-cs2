'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Activity, Coins, Gift, LayoutDashboard, ScrollText, Settings, ShieldCheck, Swords, Trophy, UserCheck, Users, BarChart3, Shield, Eye } from 'lucide-react';
import { cx } from '../ui/basic';

const ICONS = { overview: LayoutDashboard, registrations: UserCheck, players: Users, spectators: Eye, teams: Shield, tournament: Trophy, matches: Swords, economy: Coins, rewards: Gift, stats: BarChart3, settings: Settings, roles: ShieldCheck, audit: ScrollText, integrations: Activity };

export function AdminNav({ items }: { items: { key: keyof typeof ICONS; href: string; label: string; badge?: number }[] }) {
  const path = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto scrollbar-thin lg:flex-col" aria-label="Admin">
      {items.map((i) => {
        const Icon = ICONS[i.key];
        const active = i.href === '/admin' ? path === '/admin' : path.startsWith(i.href);
        return (
          <Link key={i.href} href={i.href} aria-current={active ? 'page' : undefined}
            className={cx('flex shrink-0 items-center gap-2.5 rounded-[10px] px-3 py-2 text-sm transition-colors', active ? 'bg-violet/15 text-snow' : 'text-mute hover:bg-white/[0.04] hover:text-snow')}>
            <Icon className="size-4" />{i.label}
            {!!i.badge && <span className="nums ml-auto rounded-full bg-gold/20 px-1.5 text-[11px] text-gold">{i.badge}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
