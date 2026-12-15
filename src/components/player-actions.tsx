'use client';
// Interactive pieces for logged-in players: invites, votes, password, avatar, reward redemption.
import { useRouter } from 'next/navigation';
import { Check, Gift, Lock, Upload, UserPlus, Vote } from 'lucide-react';
import { useState } from 'react';
import { act, readImageFile } from '@/lib/client';
import { fmtNum } from '@/lib/format';
import { useI18n, useToast } from './providers';
import { Avatar, Button, Progress } from './ui/basic';
import { burstConfetti, Field, Input, Modal, Select } from './ui/interactive';

function useAction() {
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const run = async <T,>(fn: () => Promise<T>, ok?: string) => {
    setBusy(true);
    try { const r = await fn(); if (ok) toast('ok', ok); router.refresh(); return r; } catch (e) { toast('error', (e as Error).message); return undefined; } finally { setBusy(false); }
  };
  return { busy, run };
}

export function CaptainInvite({ teamId, agents }: { teamId: string; agents: { id: string; nickname: string }[] }) {
  const { t } = useI18n();
  const { busy, run } = useAction();
  const [pid, setPid] = useState(agents[0]?.id ?? '');
  return (
    <div className="flex gap-2">
      <Select value={pid} onChange={(e) => setPid(e.target.value)} aria-label={t.teams.invite}>{agents.map((a) => <option key={a.id} value={a.id}>{a.nickname}</option>)}</Select>
      <Button variant="ghost" disabled={busy || !pid} onClick={() => run(() => act('captain.invite', { teamId, playerId: pid }), t.teams.invited)}><UserPlus className="size-4" /></Button>
    </div>
  );
}

export function InviteResponse({ inviteId, teamName }: { inviteId: string; teamName: string }) {
  const { t } = useI18n();
  const { busy, run } = useAction();
  return (
    <div className="tile flex flex-wrap items-center gap-3 px-3 py-2.5">
      <span className="font-medium">{teamName}</span>
      <div className="ml-auto flex gap-2">
        <Button size="sm" disabled={busy} onClick={() => run(() => act('invite.respond', { inviteId, accept: true }), t.me.accept)}>{t.me.accept}</Button>
        <Button size="sm" variant="quiet" disabled={busy} onClick={() => run(() => act('invite.respond', { inviteId, accept: false }))}>{t.me.decline}</Button>
      </div>
    </div>
  );
}

export function VoteBox({ players, mine }: { players: { id: string; nickname: string; avatarUrl: string | null; teamName: string | null }[]; mine: string | null }) {
  const { t, f } = useI18n();
  const { busy, run } = useAction();
  const [pid, setPid] = useState(mine ?? '');
  const current = players.find((p) => p.id === mine);
  return (
    <div>
      {current && <p className="mb-3 flex items-center gap-2 text-sm"><Check className="size-4 text-win" />{f(t.me.voted, { nick: current.nickname })}</p>}
      <div className="flex gap-2">
        <Select value={pid} onChange={(e) => setPid(e.target.value)} aria-label={t.me.vote}>
          <option value="">—</option>
          {players.map((p) => <option key={p.id} value={p.id}>{p.nickname}{p.teamName ? ` (${p.teamName})` : ''}</option>)}
        </Select>
        <Button disabled={busy || !pid || pid === mine} onClick={() => run(() => act('vote.cast', { playerId: pid }), t.me.voteFor)}><Vote className="size-4" />{t.me.voteFor}</Button>
      </div>
    </div>
  );
}

export function ChangePassword({ forced }: { forced?: boolean }) {
  const { t } = useI18n();
  const { busy, run } = useAction();
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  return (
    <form className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end" onSubmit={async (e) => { e.preventDefault(); const r = await run(() => act('password.change', { current: forced ? null : cur, next }), t.me.passwordChanged); if (r !== undefined) { setCur(''); setNext(''); } }}>
      {!forced && <Field label={t.me.currentPassword}><Input type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} required /></Field>}
      <Field label={t.me.newPassword} hint={t.auth.activateLead}><Input type="password" autoComplete="new-password" minLength={10} value={next} onChange={(e) => setNext(e.target.value)} required /></Field>
      <Button type="submit" disabled={busy}><Lock className="size-4" />{t.common.save}</Button>
    </form>
  );
}

export function AvatarUpload({ current, name }: { current: string | null; name: string }) {
  const { t } = useI18n();
  const toast = useToast();
  const { busy, run } = useAction();
  return (
    <label className="group relative cursor-pointer" title={t.register.avatar}>
      <Avatar src={current} name={name} size={88} className="ring-2 ring-violet/40" />
      <span className="absolute inset-0 grid place-items-center rounded-full bg-night/60 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"><Upload className="size-5" /></span>
      <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only" disabled={busy}
        onChange={async (e) => {
          const file = e.target.files?.[0]; if (!file) return;
          try { const url = await readImageFile(file); await run(() => act('profile.avatar', { avatarUrl: url })); } catch (err) { toast('error', (t.errors as Record<string, string>)[(err as Error).message] ?? t.errors.generic); }
        }} />
    </label>
  );
}

export function RedeemButton({ reward, balance, blockers }: { reward: { id: string; name: string; price: number; requiresApproval: boolean; outOfStock: boolean }; balance: number | null; blockers: string[] }) {
  const { t, f, lang } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  if (balance == null) return <Button variant="ghost" size="sm" onClick={() => router.push('/login')}>{t.rewards.loginToRedeem}</Button>;
  if (reward.outOfStock) return <Button size="sm" variant="ghost" disabled>{t.rewards.outOfStock}</Button>;
  if (blockers.length) return <Button size="sm" variant="ghost" disabled><Lock className="size-3.5" />{t.rewards.locked}</Button>;
  if (balance < reward.price) return (
    <div className="w-full">
      <Progress value={(balance / reward.price) * 100} tone="gold" label={f(t.rewards.progress, { pct: Math.floor((balance / reward.price) * 100) })} />
      <p className="mt-1.5 text-xs text-mute">{f(t.rewards.progress, { pct: Math.floor((balance / reward.price) * 100) })}</p>
    </div>
  );
  const confirm = async (e: React.MouseEvent) => {
    setBusy(true);
    try {
      await act('reward.redeem', { rewardId: reward.id });
      setOpen(false); toast('ok', `${t.rewards.redeemed}: ${reward.name}`); burstConfetti({ x: e.clientX, y: e.clientY }); router.refresh();
    } catch (err) { toast('error', (err as Error).message); } finally { setBusy(false); }
  };
  return (
    <>
      <Button size="sm" variant="gold" onClick={() => setOpen(true)}><Gift className="size-4" />{t.rewards.redeem}</Button>
      <Modal open={open} onClose={() => setOpen(false)} title={f(t.rewards.confirmTitle, { name: reward.name })}
        footer={<><Button variant="quiet" onClick={() => setOpen(false)}>{t.common.cancel}</Button><Button variant="gold" disabled={busy} onClick={confirm}>{t.rewards.redeem}</Button></>}>
        <p className="text-sm text-mute">{f(t.rewards.confirmText, { price: fmtNum(reward.price, lang) })}</p>
        <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <div className="tile p-3"><div className="text-xs text-mute">{t.coins.balance}</div><div className="nums text-lg">{fmtNum(balance, lang)}</div></div>
          <div className="tile p-3"><div className="text-xs text-mute">→</div><div className="nums text-lg text-gold">{fmtNum(balance - reward.price, lang)}</div></div>
        </div>
        {reward.requiresApproval && <p className="mt-3 text-xs text-faint">{t.rewards.needsApproval}</p>}
      </Modal>
    </>
  );
}
