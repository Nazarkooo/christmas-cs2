'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { post } from '@/lib/client';
import { useI18n, useToast } from './providers';
import { Button } from './ui/basic';
import { Field, Input } from './ui/interactive';

export function LoginForm({ next }: { next?: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setErr(null);
      const fd = new FormData(e.currentTarget);
      try { await post('/api/auth/login', { identifier: fd.get('identifier'), password: fd.get('password') }); router.push(next && next.startsWith('/') ? next : '/me'); router.refresh(); }
      catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
    }}>
      <Field label={t.auth.identifier}><Input name="identifier" autoComplete="username" required /></Field>
      <Field label={t.auth.password} error={err}><Input name="password" type="password" autoComplete="current-password" required aria-invalid={!!err} /></Field>
      <Button type="submit" className="w-full" disabled={busy}>{t.auth.submit}</Button>
      <p className="text-center text-sm"><Link href="/forgot" className="text-mute hover:text-snow">{t.auth.forgot}</Link></p>
    </form>
  );
}

export function SetPasswordForm({ token, label }: { token: string; label: string }) {
  const { t } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setErr(null);
      const fd = new FormData(e.currentTarget);
      if (fd.get('password') !== fd.get('confirm')) { setErr(t.errors.validation); setBusy(false); return; }
      try { await post('/api/auth/activate', { token, password: fd.get('password') }); toast('ok', t.auth.activated); router.push('/login'); }
      catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
    }}>
      <Field label={t.auth.newPassword} hint={t.auth.activateLead}><Input name="password" type="password" autoComplete="new-password" minLength={10} required /></Field>
      <Field label={t.common.confirm} error={err}><Input name="confirm" type="password" autoComplete="new-password" minLength={10} required aria-invalid={!!err} /></Field>
      <Button type="submit" className="w-full" disabled={busy}>{label}</Button>
    </form>
  );
}

export function ForgotForm() {
  const { t } = useI18n();
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (sent) return <p className="text-sm text-mute">{t.auth.resetSent}</p>;
  return (
    <form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault(); setErr(null);
      try { await post('/api/auth/forgot', { email: new FormData(e.currentTarget).get('email') }); setSent(true); } catch (x) { setErr((x as Error).message); }
    }}>
      <Field label={t.register.email} error={err}><Input name="email" type="email" autoComplete="email" required /></Field>
      <Button type="submit" className="w-full">{t.auth.sendLink}</Button>
    </form>
  );
}
