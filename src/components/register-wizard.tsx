'use client';
// Multi-step registration: choose solo/team → details → review → submit → per-player Steam verification results.
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, CircleAlert, Clock, Crown, Eye, HeartHandshake, ImagePlus, User, Users, XCircle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ApiError, post, readImageFile } from '@/lib/client';
import { useI18n } from './providers';
import { Avatar, Badge, Button, cx, LinkButton, statusTone } from './ui/basic';
import { burstConfetti, Field, Input, Toggle } from './ui/interactive';

type P = { fullName: string; email: string; nickname: string; steamUrl: string; discord: string; telegram: string };
const emptyP = (): P => ({ fullName: '', email: '', nickname: '', steamUrl: '', discord: '', telegram: '' });
type Result = { nickname: string; status: string; message: string; hours: number | null }[];

const cleanTg = (v: string) => v.trim().replace(/^(https?:\/\/)?(t\.me|telegram\.me)\//i, '').replace(/^@/, '');
const tgOk = (v: string) => /^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(cleanTg(v));
export type SpectatorCfg = { enabled: boolean; min: number; rate: number; jarUrl: string; charityName: string; playerMin: number };
export function RegisterWizard({ teamSize, minHours, freeAgents, spectator }: { teamSize: number; minHours: number; freeAgents: boolean; spectator: SpectatorCfg }) {
  const { t, f } = useI18n();
  const router = useRouter();
  const [type, setType] = useState<'SOLO' | 'TEAM' | 'SPECTATOR' | null>(null);
  const [fan, setFan] = useState({ fullName: '', nickname: '', telegram: '', password: '', password2: '' });
  const [fanDone, setFanDone] = useState(false);
  const [step, setStep] = useState(0);
  const [solo, setSolo] = useState<P & { avatarUrl: string; joinFreeAgents: boolean }>({ ...emptyP(), avatarUrl: '', joinFreeAgents: true });
  const [team, setTeam] = useState({ teamName: '', tag: '', logoUrl: '', captainIndex: 0, players: Array.from({ length: teamSize }, emptyP) });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [issues, setIssues] = useState<Record<string, string>>({});
  const [result, setResult] = useState<Result | null>(null);
  const steps = type === 'TEAM' ? [t.register.steps.type, t.register.steps.details, t.register.steps.players, t.register.steps.review] : [t.register.steps.type, t.register.steps.details, t.register.steps.review];
  const last = steps.length - 1;

  const submit = async () => {
    setBusy(true); setError(null); setIssues({});
    try {
      if (type === 'SPECTATOR') {
        await post('/api/register/spectator', { fullName: fan.fullName, nickname: fan.nickname, telegram: fan.telegram, password: fan.password });
        setFanDone(true); burstConfetti(); router.refresh(); return;
      }
      if (type === 'SOLO') {
        const r = await post<{ steam: { status: string; message: string; hours: number | null } }>('/api/register/solo', { ...solo, avatarUrl: solo.avatarUrl || null, joinFreeAgents: freeAgents && solo.joinFreeAgents });
        setResult([{ nickname: solo.nickname, ...r.steam }]);
      } else {
        const r = await post<{ players: Result }>('/api/register/team', { ...team, tag: team.tag.toUpperCase(), logoUrl: team.logoUrl || null });
        setResult(r.players);
      }
      setStep(last + 1); burstConfetti();
    } catch (e) {
      const err = e as ApiError;
      setError(err.message);
      setIssues(Object.fromEntries((err.issues || []).map((i) => [i.path, i.message])));
    } finally { setBusy(false); }
  };

  const image = async (file: File | undefined, set: (v: string) => void) => {
    if (!file) return;
    try { set(await readImageFile(file)); setError(null); } catch (e) { setError((t.errors as Record<string, string>)[(e as Error).message] ?? t.errors.generic); }
  };
  const valid = (p: P) => p.fullName.trim().length >= 3 && (!p.email.trim() || /\S+@\S+\.\S+/.test(p.email)) && p.nickname.trim().length >= 2 && /steamcommunity\.com\/(id|profiles)\/|^7656119\d{10}$/.test(p.steamUrl.trim()) && /^@?[A-Za-z0-9._]{2,32}(#\d{4})?$/.test(p.discord.trim()) && tgOk(p.telegram);
  const canNext = step === 0 ? !!type
    : type === 'SPECTATOR' ? fan.fullName.trim().length >= 3 && fan.nickname.trim().length >= 2 && tgOk(fan.telegram) && fan.password.length >= 10 && fan.password === fan.password2
    : type === 'SOLO' ? valid(solo)
      : step === 1 ? team.teamName.trim().length >= 2 && /^[A-Za-z0-9]{2,5}$/.test(team.tag)
        : step === 2 ? team.players.every(valid) : true;

  const playerFields = (p: P, set: (patch: Partial<P>) => void, prefix: string) => (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label={t.register.fullName} error={issues[`${prefix}fullName`]}><Input value={p.fullName} onChange={(e) => set({ fullName: e.target.value })} autoComplete="name" required /></Field>
      <Field label={t.register.nickname} error={issues[`${prefix}nickname`]}><Input value={p.nickname} onChange={(e) => set({ nickname: e.target.value })} maxLength={24} required /></Field>
      <Field label={t.register.steamUrl} error={issues[`${prefix}steamUrl`]}><Input value={p.steamUrl} onChange={(e) => set({ steamUrl: e.target.value })} placeholder="https://steamcommunity.com/id/…" inputMode="url" required /></Field>
      <Field label={t.register.discord} hint={t.register.discordHint} error={issues[`${prefix}discord`]}><Input value={p.discord} onChange={(e) => set({ discord: e.target.value })} placeholder="nickname" autoComplete="off" required /></Field>
      <Field label={t.register.telegram} hint={t.register.telegramHint} error={issues[`${prefix}telegram`] ?? (p.telegram.trim() && !tgOk(p.telegram) ? t.errors.telegram_invalid : undefined)}><Input value={p.telegram} onChange={(e) => set({ telegram: e.target.value })} placeholder="@username" autoComplete="off" required /></Field>
    </div>
  );

  if (fanDone) return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
      <div className="flex items-center gap-3"><CheckCircle2 className="size-8 text-win" /><h2 className="text-2xl font-bold">{t.register.fanDoneTitle}</h2></div>
      <p className="max-w-[62ch] text-mute">{f(t.register.fanDoneLead, { min: spectator.min, charity: spectator.charityName })}</p>
      <div className="tile grid gap-2 p-4 text-sm sm:grid-cols-3">
        {[spectator.min, spectator.min * 2, spectator.min * 4].map((uah) => <p key={uah}><b className="nums text-gold">{uah} ₴</b> → <b className="nums text-snow">{Math.floor(uah * spectator.rate)}</b> AppexCoins</p>)}
      </div>
      <p className="rounded-[10px] border border-gold/40 bg-gold/10 px-3 py-2.5 text-sm text-snow"><b className="text-gold">{t.register.fanCommentTitle}</b> {f(t.register.fanComment, { name: fan.fullName || '—' })}</p>
      <div className="flex flex-wrap gap-3">
        {spectator.jarUrl && <a href={spectator.jarUrl} target="_blank" rel="noreferrer" className="pc-donate inline-flex h-11 items-center gap-2 px-5 text-sm font-bold text-night"><HeartHandshake className="size-4" />{f(t.register.fanDonate, { min: spectator.min })}</a>}
        <LinkButton href="/coins" variant="ghost">{t.register.fanToBets}</LinkButton>
      </div>
    </motion.div>
  );

  if (result) return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
      <div className="flex items-center gap-3"><CheckCircle2 className="size-8 text-win" /><h2 className="text-2xl font-bold">{t.register.doneTitle}</h2></div>
      <p className="max-w-[60ch] text-mute">{t.register.doneLead}</p>
      <ul className="space-y-2">
        {result.map((r) => {
          const Icon = r.status === 'VERIFIED' ? CheckCircle2 : r.status === 'REJECTED' ? XCircle : Clock;
          return (
            <li key={r.nickname} className="tile flex flex-wrap items-center gap-3 px-3 py-2.5">
              <Icon className={cx('size-5', r.status === 'VERIFIED' ? 'text-win' : r.status === 'REJECTED' ? 'text-loss' : 'text-gold')} />
              <span className="font-medium">{r.nickname}</span>
              <Badge tone={statusTone(r.status)}>{(t.status as Record<string, string>)[r.status] ?? r.status}</Badge>
              <span className="w-full text-xs text-mute sm:ml-auto sm:w-auto">{r.message}</span>
            </li>
          );
        })}
      </ul>
      <LinkButton href="/" variant="ghost">{t.common.toHome}</LinkButton>
    </motion.div>
  );

  return (
    <div>
      <ol className="mb-8 flex items-center gap-2" aria-label="Progress">
        {steps.map((s, i) => (
          <li key={s} className="flex flex-1 items-center gap-2">
            <span className={cx('nums grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold transition-colors', i < step ? 'bg-violet text-night' : i === step ? 'bg-violet/20 text-violet ring-1 ring-violet' : 'bg-white/5 text-faint')} aria-current={i === step ? 'step' : undefined}>{i + 1}</span>
            <span className={cx('hidden text-sm sm:inline', i === step ? 'text-snow' : 'text-mute')}>{s}</span>
            {i < steps.length - 1 && <span className="h-px flex-1 bg-frost/10"><motion.span className="block h-full bg-violet" initial={false} animate={{ width: i < step ? '100%' : '0%' }} /></span>}
          </li>
        ))}
      </ol>

      <AnimatePresence mode="wait">
        <motion.div key={step} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.2 }}>
          {step === 0 && (
            <div className={cx('grid gap-4', spectator.enabled ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
              {([['SOLO', User, t.register.solo, t.register.soloLead], ['TEAM', Users, t.register.team, f(t.register.teamLead, {})], ...(spectator.enabled ? [['SPECTATOR', Eye, t.register.fan, f(t.register.fanLead, { min: spectator.min, coins: Math.floor(spectator.min * spectator.rate) })]] : [])] as ['SOLO' | 'TEAM' | 'SPECTATOR', typeof User, string, string][]).map(([k, Icon, title, lead]) => (
                <button key={k} type="button" onClick={() => setType(k)} aria-pressed={type === k}
                  className={cx('tile flex flex-col items-start gap-3 p-5 text-left transition-colors hover:border-violet/50', type === k && 'border-violet bg-violet/10')}>
                  <Icon className="size-7 text-violet" />
                  <span className="display text-lg font-semibold">{title}</span>
                  <span className="text-sm text-mute">{lead}</span>
                </button>
              ))}
              <p className={cx('text-xs text-faint', spectator.enabled ? 'sm:col-span-3' : 'sm:col-span-2')}>{f(t.register.coinsNote, { player: spectator.playerMin, playerCoins: Math.floor(spectator.playerMin * spectator.rate), rate: spectator.rate })} {t.register.steamNote}</p>
            </div>
          )}

          {step === 1 && type === 'SPECTATOR' && (
            <div className="space-y-4">
              <Field label={t.register.fullName} hint={t.register.fanNameHint}><Input value={fan.fullName} onChange={(e) => setFan((s) => ({ ...s, fullName: e.target.value }))} autoComplete="name" required /></Field>
              <Field label={t.register.fanNick} hint={t.register.fanNickHint}><Input value={fan.nickname} onChange={(e) => setFan((s) => ({ ...s, nickname: e.target.value }))} maxLength={24} autoComplete="username" required /></Field>
              <Field label={t.register.telegram} hint={t.register.telegramHint} error={fan.telegram.trim() && !tgOk(fan.telegram) ? t.errors.telegram_invalid : undefined}><Input value={fan.telegram} onChange={(e) => setFan((s) => ({ ...s, telegram: e.target.value }))} placeholder="@username" autoComplete="off" required /></Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t.auth.password} hint={t.register.fanPwHint}><Input type="password" value={fan.password} onChange={(e) => setFan((s) => ({ ...s, password: e.target.value }))} autoComplete="new-password" required /></Field>
                <Field label={t.register.fanPw2} error={fan.password2 && fan.password !== fan.password2 ? t.register.fanPwMismatch : undefined}><Input type="password" value={fan.password2} onChange={(e) => setFan((s) => ({ ...s, password2: e.target.value }))} autoComplete="new-password" required /></Field>
              </div>
            </div>
          )}

          {step === 1 && type === 'SOLO' && (
            <div className="space-y-5">
              <div className="flex items-center gap-4">
                <Avatar src={solo.avatarUrl || null} name={solo.nickname || '?'} size={64} />
                <label className="cursor-pointer text-sm text-violet hover:underline">
                  <ImagePlus className="mr-1 inline size-4" />{t.register.avatar}
                  <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only" onChange={(e) => image(e.target.files?.[0], (v) => setSolo((s) => ({ ...s, avatarUrl: v })))} />
                </label>
                <span className="text-xs text-faint">{t.register.uploadHint}</span>
              </div>
              {playerFields(solo, (p) => setSolo((s) => ({ ...s, ...p })), '')}
              {freeAgents && <Toggle checked={solo.joinFreeAgents} onChange={(v) => setSolo((s) => ({ ...s, joinFreeAgents: v }))} label={t.register.freeAgents} />}
            </div>
          )}

          {step === 1 && type === 'TEAM' && (
            <div className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
                <Field label={t.register.teamName} error={issues.teamName}><Input value={team.teamName} onChange={(e) => setTeam((s) => ({ ...s, teamName: e.target.value }))} maxLength={32} required /></Field>
                <Field label={t.register.tag} hint="2–5" error={issues.tag}><Input value={team.tag} onChange={(e) => setTeam((s) => ({ ...s, tag: e.target.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase() }))} maxLength={5} required /></Field>
              </div>
              <div className="flex items-center gap-4">
                <span className="grid size-16 place-items-center overflow-hidden rounded-[12px] border border-frost/10 bg-ink-2">{team.logoUrl ? <img src={team.logoUrl} alt="" className="size-full object-contain" /> : <span className="nums font-bold text-frost">{team.tag || '?'}</span>}</span>
                <label className="cursor-pointer text-sm text-violet hover:underline"><ImagePlus className="mr-1 inline size-4" />{t.register.logo}
                  <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only" onChange={(e) => image(e.target.files?.[0], (v) => setTeam((s) => ({ ...s, logoUrl: v })))} /></label>
                <span className="text-xs text-faint">{t.register.uploadHint}</span>
              </div>
            </div>
          )}

          {step === 2 && type === 'TEAM' && (
            <div className="space-y-4">
              {team.players.map((p, i) => (
                <fieldset key={i} className="tile p-4">
                  <legend className="flex items-center gap-2 px-1 text-sm font-medium">
                    {f(t.register.playerN, { n: i + 1 })}
                    <button type="button" onClick={() => setTeam((s) => ({ ...s, captainIndex: i }))} aria-pressed={team.captainIndex === i}
                      className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs', team.captainIndex === i ? 'bg-gold/15 text-gold' : 'text-faint hover:text-mute')}>
                      <Crown className="size-3" />{t.register.captain}
                    </button>
                  </legend>
                  {playerFields(p, (patch) => setTeam((s) => ({ ...s, players: s.players.map((x, j) => (j === i ? { ...x, ...patch } : x)) })), `players.${i}.`)}
                </fieldset>
              ))}
            </div>
          )}

          {step === last && step > 0 && (
            <div className="space-y-4">
              {type === 'SPECTATOR' ? (
                <dl className="grid gap-2 text-sm sm:grid-cols-2">
                  {[[t.register.fullName, fan.fullName], [t.register.fanNick, fan.nickname], [t.register.telegram, '@' + cleanTg(fan.telegram)]].map(([k, v]) => <div key={k} className="tile px-3 py-2"><dt className="text-xs text-mute">{k}</dt><dd className="truncate">{v}</dd></div>)}
                  <p className="text-xs text-mute sm:col-span-2">{f(t.register.fanReview, { min: spectator.min, coins: Math.floor(spectator.min * spectator.rate), charity: spectator.charityName })}</p>
                </dl>
              ) : type === 'SOLO' ? (
                <dl className="grid gap-2 text-sm sm:grid-cols-2">
                  {[[t.register.fullName, solo.fullName], [t.register.nickname, solo.nickname], [t.register.steamUrl, solo.steamUrl], [t.register.discord, solo.discord], [t.register.telegram, '@' + cleanTg(solo.telegram)]].map(([k, v]) => <div key={k} className="tile px-3 py-2"><dt className="text-xs text-mute">{k}</dt><dd className="truncate">{v}</dd></div>)}
                </dl>
              ) : (
                <>
                  <p className="display text-xl font-semibold">{team.teamName} <span className="text-mute">[{team.tag}]</span></p>
                  <ul className="space-y-1.5 text-sm">{team.players.map((p, i) => <li key={i} className="tile flex flex-wrap gap-x-4 gap-y-1 px-3 py-2"><span className="font-medium">{p.nickname}</span>{team.captainIndex === i && <Crown className="size-4 text-gold" />}<span className="text-mute">{p.fullName}</span><span className="text-violet">@{p.discord.replace(/^@/, '')}</span><span className="text-frost">TG @{cleanTg(p.telegram)}</span><span className="truncate text-faint">{p.steamUrl}</span></li>)}</ul>
                </>
              )}
              {type !== 'SPECTATOR' && <p className="text-xs text-faint">{f(t.register.lead, { h: minHours })}</p>}
            </div>
          )}
        </motion.div>
      </AnimatePresence>

      {error && <p className="mt-5 flex items-start gap-2 rounded-[10px] border border-loss/30 bg-loss/10 px-3 py-2 text-sm text-loss" role="alert"><CircleAlert className="mt-0.5 size-4 shrink-0" />{error}</p>}

      <div className="mt-8 flex justify-between gap-3">
        <Button variant="quiet" disabled={step === 0 || busy} onClick={() => setStep((s) => s - 1)}>{t.common.back}</Button>
        {step < last ? <Button disabled={!canNext} onClick={() => setStep((s) => s + 1)}>{t.common.next}</Button>
          : <Button disabled={busy} onClick={submit}>{busy ? t.register.submitting : type === 'SPECTATOR' ? t.register.fanSubmit : t.register.submit}</Button>}
      </div>
    </div>
  );
}
