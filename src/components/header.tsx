'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import { Bell, Coins, LayoutDashboard, LogOut, Menu, User, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { act, post } from '@/lib/client';
import { fmtNum, fmtRel } from '@/lib/format';
import { MusicControl } from './fx/music';
import { useI18n } from './providers';
import { buttonClass, cx } from './ui/basic';

type Props = { siteName: string; logoUrl: string; user: { username: string; balance: number | null; isAdmin: boolean; nickname: string | null } | null; unread: number; features: { predictions: boolean; rewards: boolean } };
type Note = { id: string; title: string; body: string; link: string | null; readAt: string | null; createdAt: string };

export function Header({ siteName, logoUrl, user, unread: initialUnread, features }: Props) {
  const { t, lang } = useI18n();
  const path = usePathname();
  const router = useRouter();
  const [menu, setMenu] = useState(false);
  const [balance, setBalance] = useState(user?.balance ?? null);
  const [unread, setUnread] = useState(initialUnread);
  useEffect(() => { setBalance(user?.balance ?? null); setUnread(initialUnread); }, [user?.balance, initialUnread]);
  useEffect(() => setMenu(false), [path]);

  const links = [
    { href: '/', label: t.nav.home }, { href: '/tournament', label: t.nav.tournament }, { href: '/teams', label: t.nav.teams },
    { href: '/players', label: t.nav.players }, { href: '/matches', label: t.nav.matches }, { href: '/statistics', label: t.nav.statistics },
    { href: '/leaderboard', label: t.nav.leaderboard }, ...(features.predictions ? [{ href: '/coins', label: t.nav.coins }] : []),
    ...(features.rewards ? [{ href: '/rewards', label: t.nav.rewards }] : []), { href: '/hall-of-fame', label: t.nav.hof }, { href: '/rules', label: t.nav.rules },
    ...(user ? [{ href: '/me', label: t.nav.profile }] : []),
  ];
  const active = (href: string) => (href === '/' ? path === '/' : path.startsWith(href));
  const setLang = async (l: string) => { await post('/api/lang', { lang: l }); router.refresh(); };
  const logout = async () => { await post('/api/auth/logout'); router.push('/'); router.refresh(); };

  return (
    <header className="sticky top-0 z-40">
      <div className="border-b border-frost/[0.07] bg-night/75 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1240px] items-center gap-3 px-4 sm:px-6">
          <Link href="/" className="mr-auto flex min-w-0 items-center gap-2.5" aria-label={siteName}>
            <img src={logoUrl} alt="" width={34} height={34} className="size-[34px] rounded-[9px]" />
            <span className="display truncate text-[15px] font-semibold leading-tight">
              <span className="hidden sm:inline">{siteName}</span><span className="sm:hidden">Appexoft League</span>
            </span>
          </Link>
          {user && balance != null && (
            <Link href="/coins" className="nums hidden h-9 items-center gap-1.5 rounded-[10px] bg-gold/10 px-3 text-sm font-semibold text-gold hover:bg-gold/15 sm:inline-flex" title={t.coins.balance}>
              <Coins className="size-4" /> {fmtNum(balance, lang)}
            </Link>
          )}
          {user && <Notifications unread={unread} setUnread={setUnread} onBalance={setBalance} />}
          <MusicControl />
          <div className="hidden h-9 items-center rounded-[10px] border border-frost/10 p-0.5 text-xs sm:flex" role="group" aria-label={t.common.language}>
            {(['uk', 'en'] as const).map((l) => (
              <button key={l} onClick={() => setLang(l)} aria-pressed={lang === l} className={cx('h-full rounded-[8px] px-2 font-semibold', lang === l ? 'bg-white/10 text-snow' : 'text-mute hover:text-snow')}>{l === 'uk' ? 'UA' : 'EN'}</button>
            ))}
          </div>
          {user ? (
            <div className="hidden items-center gap-1 md:flex">
              {user.isAdmin && <Link href="/admin" className={buttonClass('ghost', 'sm')}><LayoutDashboard className="size-4" />{t.nav.admin}</Link>}
              <button onClick={logout} className={buttonClass('quiet', 'sm')} aria-label={t.nav.logout}><LogOut className="size-4" /></button>
            </div>
          ) : (
            <div className="hidden items-center gap-2 md:flex">
              <Link href="/login" className={buttonClass('quiet', 'sm')}>{t.nav.login}</Link>
              <Link href="/register" className={buttonClass('primary', 'sm')}>{t.nav.register}</Link>
            </div>
          )}
          <button className="grid size-9 place-items-center rounded-[10px] text-mute hover:text-snow lg:hidden" onClick={() => setMenu(true)} aria-label={t.nav.menu} aria-expanded={menu}><Menu className="size-5" /></button>
        </div>
        <nav className="mx-auto hidden max-w-[1240px] px-4 sm:px-6 lg:block" aria-label="Main">
          <ul className="no-scrollbar flex gap-0.5 overflow-x-auto">
            {links.map((l) => (
              <li key={l.href}>
                <Link href={l.href} aria-current={active(l.href) ? 'page' : undefined}
                  className={cx('nav-link group relative inline-flex h-10 items-center whitespace-nowrap px-2 text-[13px] font-medium transition-colors xl:px-3 xl:text-[13.5px]', active(l.href) ? 'text-snow' : 'text-mute hover:text-snow')}>
                  {l.label}
                  {active(l.href)
                    ? <motion.span layoutId="nav-underline" className="absolute inset-x-2 bottom-1.5 h-[2px] rounded-full bg-violet xl:inset-x-3" />
                    : <span className="absolute inset-x-2 bottom-1.5 h-[2px] origin-left scale-x-0 rounded-full bg-frost/40 transition-transform duration-200 group-hover:scale-x-100 xl:inset-x-3" aria-hidden />}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <div className="relative h-2.5 overflow-hidden opacity-70" aria-hidden><div className="garland garland-a absolute inset-0" /><div className="garland garland-b absolute inset-0" /></div>

      <AnimatePresence>
        {menu && (
          <motion.div className="fixed inset-0 z-50 bg-night/80 backdrop-blur-sm lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMenu(false)}>
            <motion.nav initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={{ type: 'spring', stiffness: 400, damping: 40 }} onClick={(e) => e.stopPropagation()}
              className="panel absolute inset-y-0 right-0 flex w-[min(86vw,340px)] flex-col rounded-none rounded-l-[18px] p-4" aria-label="Mobile">
              <div className="mb-4 flex items-center justify-between">
                <span className="display font-semibold">{t.nav.menu}</span>
                <button onClick={() => setMenu(false)} aria-label={t.common.close} className="p-1 text-mute"><X className="size-5" /></button>
              </div>
              {user && balance != null && <Link href="/coins" className="nums mb-3 flex items-center gap-2 rounded-[10px] bg-gold/10 px-3 py-2 font-semibold text-gold"><Coins className="size-4" />{fmtNum(balance, lang)} APC</Link>}
              <ul className="flex flex-col gap-0.5">
                {links.map((l) => <li key={l.href}><Link href={l.href} className={cx('block rounded-[10px] px-3 py-2.5 text-[15px]', active(l.href) ? 'bg-violet/15 text-snow' : 'text-mute')}>{l.label}</Link></li>)}
              </ul>
              <div className="mt-auto flex flex-col gap-2 pt-4">
                <div className="flex gap-2">{(['uk', 'en'] as const).map((l) => <button key={l} onClick={() => setLang(l)} className={buttonClass(lang === l ? 'ghost' : 'quiet', 'sm', 'flex-1')}>{l === 'uk' ? 'Українська' : 'English'}</button>)}</div>
                {user ? (
                  <>
                    {user.isAdmin && <Link href="/admin" className={buttonClass('ghost')}><LayoutDashboard className="size-4" />{t.nav.admin}</Link>}
                    <button onClick={logout} className={buttonClass('quiet')}><LogOut className="size-4" />{t.nav.logout}</button>
                  </>
                ) : (
                  <>
                    <Link href="/register" className={buttonClass('primary')}>{t.nav.register}</Link>
                    <Link href="/login" className={buttonClass('ghost')}><User className="size-4" />{t.nav.login}</Link>
                  </>
                )}
              </div>
            </motion.nav>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}

function Notifications({ unread, setUnread, onBalance }: { unread: number; setUnread: (n: number) => void; onBalance: (b: number | null) => void }) {
  const { t, lang } = useI18n();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState<Note[] | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const refresh = useCallback(async () => {
    const res = await fetch('/api/me').then((r) => r.json()).catch(() => null);
    if (res?.ok && res.data.user) { setNotes(res.data.notifications); setUnread(res.data.unread); onBalance(res.data.user.balance); }
  }, [setUnread, onBalance]);
  useEffect(() => { const i = setInterval(refresh, 60000); return () => clearInterval(i); }, [refresh]);
  useEffect(() => {
    if (!open) return;
    refresh();
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open, refresh]);
  const markAll = async () => { await act('notifications.read', {}); setUnread(0); setNotes((n) => n?.map((x) => ({ ...x, readAt: x.readAt ?? new Date().toISOString() })) ?? null); };
  return (
    <div className="relative" ref={box}>
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={`${t.nav.notifications}${unread ? ` (${unread})` : ''}`} className="relative grid size-9 place-items-center rounded-[10px] text-mute hover:bg-white/5 hover:text-snow">
        <Bell className="size-[18px]" />
        {unread > 0 && <span className="nums absolute -right-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-violet px-1 text-[10px] font-bold text-night">{unread > 9 ? '9+' : unread}</span>}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} className="notif-panel fixed inset-x-3 top-[4.9rem] z-50 overflow-hidden sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[min(calc(100vw-2rem),380px)]">
            <div className="flex items-center justify-between border-b border-frost/[0.07] px-4 py-3">
              <span className="text-sm font-semibold">{t.notifications.title}</span>
              {unread > 0 && <button onClick={markAll} className="text-xs text-violet hover:underline">{t.notifications.markAll}</button>}
            </div>
            <ul className="max-h-[60vh] overflow-y-auto scrollbar-thin">
              {notes === null ? <li className="p-4"><div className="skeleton h-10" /></li>
                : notes.length === 0 ? <li className="px-4 py-8 text-center text-sm text-mute">{t.notifications.empty}</li>
                  : notes.map((n) => (
                    <li key={n.id}>
                      <button onClick={() => { setOpen(false); act('notifications.read', { ids: [n.id] }).catch(() => undefined); if (n.link) router.push(n.link); }}
                        className="flex w-full gap-3 border-b border-frost/[0.05] px-4 py-3 text-left hover:bg-white/[0.03]">
                        <span className={cx('mt-1.5 size-2 shrink-0 rounded-full', n.readAt ? 'bg-transparent' : 'bg-violet')} />
                        <span className="min-w-0">
                          <span className="block text-sm">{n.title}</span>
                          {n.body && <span className="block truncate text-xs text-mute">{n.body}</span>}
                          <span className="mt-0.5 block text-[11px] text-faint">{fmtRel(n.createdAt, lang)}</span>
                        </span>
                      </button>
                    </li>
                  ))}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
