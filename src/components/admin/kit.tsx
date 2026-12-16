'use client';
// Admin building blocks: every button runs a server action through /api/admin/<action>,
// optionally collecting fields (reason, amounts…) in a modal first. Results that carry one-time links are shown once.
import { useRouter } from 'next/navigation';
import { Check, Copy } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { adminAct, readImageFile } from '@/lib/client';
import { useI18n, useToast } from '../providers';
import { Button, cx } from '../ui/basic';
import { Field, Input, Modal, Select, Textarea, Toggle } from '../ui/interactive';

export type FieldDef = {
  name: string; label: string; type?: 'text' | 'number' | 'textarea' | 'select' | 'checkbox' | 'datetime' | 'image' | 'url' | 'email';
  options?: { value: string; label: string }[]; required?: boolean; hint?: string; placeholder?: string; step?: number; nullable?: boolean;
  /** Dot path in the submitted payload (default: name). */ to?: string;
  /** Conversion before submit. */ cast?: 'number' | 'list' | 'emptyNull' | 'bool' | 'tracks';
  /** Only submit when changed from the initial value. */ onlyIfChanged?: boolean;
};

// Build the action payload from field definitions (declarative, so server pages can pass it to this client form).
export function buildPayload(fields: FieldDef[], values: Values, initial: Values) {
  const out: Values = {};
  for (const f of fields) {
    let v = values[f.name];
    if (f.onlyIfChanged && v === initial[f.name]) continue;
    if (f.cast === 'number') v = v === '' || v == null ? null : Number(v);
    if (f.cast === 'list') v = String(v ?? '').split(',').map((x) => x.trim()).filter(Boolean);
    if (f.cast === 'emptyNull') v = v === '' || v == null ? null : v;
    if (f.cast === 'bool') v = !!v;
    if (f.cast === 'tracks') v = String(v ?? '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const i = l.lastIndexOf('|'); return i > 0 ? { title: l.slice(0, i).trim(), url: l.slice(i + 1).trim() } : { title: l.split('/').pop() ?? 'Track', url: l }; });
    const path = (f.to ?? f.name).split('.');
    let cur = out;
    for (const k of path.slice(0, -1)) cur = (cur[k] ??= {}) as Values;
    cur[path[path.length - 1]] = v;
  }
  return out;
}
type Values = Record<string, unknown>;

const toLocalInput = (v: unknown) => {
  if (!v) return '';
  const d = new Date(v as string);
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 16);
};

export function FieldInput({ f, value, onChange }: { f: FieldDef; value: unknown; onChange: (v: unknown) => void }) {
  const toast = useToast();
  switch (f.type) {
    case 'textarea': return <Field label={f.label} hint={f.hint}><Textarea value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} required={f.required} placeholder={f.placeholder} /></Field>;
    case 'select': return <Field label={f.label} hint={f.hint}><Select value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} required={f.required}>{f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></Field>;
    case 'checkbox': return <div className="pt-1"><Toggle checked={!!value} onChange={onChange} label={f.label} /></div>;
    case 'number': return <Field label={f.label} hint={f.hint}><Input type="number" step={f.step ?? 1} value={value == null ? '' : String(value)} onChange={(e) => onChange(e.target.value === '' ? (f.nullable ? null : '') : Number(e.target.value))} required={f.required} placeholder={f.placeholder} /></Field>;
    case 'datetime': return <Field label={f.label} hint={f.hint ?? 'Europe/Kyiv'}><Input type="datetime-local" value={toLocalInput(value)} onChange={(e) => onChange(e.target.value ? new Date(e.target.value).toISOString() : null)} /></Field>;
    case 'image': return (
      <Field label={f.label} hint={f.hint ?? 'https://… or upload (max 300 KB)'}>
        <div className="flex items-center gap-2">
          {typeof value === 'string' && value ? <img src={value} alt="" className="size-10 rounded-md object-cover" /> : null}
          <Input value={typeof value === 'string' && !value.startsWith('data:') ? value : ''} placeholder={typeof value === 'string' && value.startsWith('data:') ? '(uploaded image)' : 'https://'} onChange={(e) => onChange(e.target.value)} />
          <label className="shrink-0 cursor-pointer rounded-[10px] border border-frost/15 px-3 py-2 text-xs hover:bg-white/5">Upload
            <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only" onChange={async (e) => { const file = e.target.files?.[0]; if (!file) return; try { onChange(await readImageFile(file)); } catch (err) { toast('error', (err as Error).message); } }} />
          </label>
        </div>
      </Field>
    );
    default: return <Field label={f.label} hint={f.hint}><Input type={f.type === 'url' ? 'url' : f.type === 'email' ? 'email' : 'text'} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} required={f.required} placeholder={f.placeholder} /></Field>;
  }
}

function LinksResult({ data }: { data: unknown }) {
  const list: { label: string; link: string }[] = [];
  const walk = (x: unknown) => {
    if (Array.isArray(x)) x.forEach(walk);
    else if (x && typeof x === 'object') {
      const o = x as Record<string, unknown>;
      const link = (o.activationLink ?? o.link) as string | null | undefined;
      if (link) list.push({ label: String(o.username ?? o.nickname ?? ''), link });
    }
  };
  walk(data);
  const [copied, setCopied] = useState<string | null>(null);
  if (!list.length) return null;
  return (
    <div className="space-y-2">
      <p className="text-sm text-mute">One-time links. They are shown only now: send each one to its owner through a private channel (Slack DM, e-mail). Одноразові посилання — показуються лише зараз.</p>
      {list.map((l) => (
        <div key={l.link} className="tile flex items-center gap-2 px-3 py-2 text-sm">
          <span className="w-28 shrink-0 truncate font-medium">{l.label}</span>
          <code className="min-w-0 flex-1 truncate text-xs text-mute">{l.link}</code>
          <Button size="sm" variant="ghost" onClick={() => { navigator.clipboard.writeText(`${l.label}: ${l.link}`); setCopied(l.link); }}>{copied === l.link ? <Check className="size-4" /> : <Copy className="size-4" />}</Button>
        </div>
      ))}
    </div>
  );
}

const UK_DONE: Record<string, string> = { Saved: 'Збережено', Approved: 'Схвалено', 'Bracket created': 'Сітку створено', Checked: 'Перевірено', Confirmed: 'Підтверджено', Created: 'Створено', Drawn: 'Жеребкування проведено', Recomputed: 'Перераховано', Sent: 'Надіслано', Started: 'Турнір стартував', OK: 'Готово' };

export function AdminAction({ action, payload = {}, label, title, variant = 'ghost', size = 'sm', fields, confirm, initial = {}, done, onDone, disabled, className, wide }: {
  action: string; payload?: Values; label: ReactNode; title?: string; variant?: 'primary' | 'ghost' | 'quiet' | 'danger' | 'gold'; size?: 'sm' | 'md';
  fields?: FieldDef[]; confirm?: ReactNode; initial?: Values; done?: string; onDone?: (data: unknown) => void; disabled?: boolean; className?: string; wide?: boolean;
}) {
  const toast = useToast();
  const { t, lang } = useI18n();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [values, setValues] = useState<Values>(initial);
  const [result, setResult] = useState<unknown>(null);
  const needsModal = !!(fields?.length || confirm);
  const run = async () => {
    setBusy(true);
    try {
      const data = await adminAct(action, { ...payload, ...values });
      toast('ok', lang === 'uk' ? (UK_DONE[done ?? 'Saved'] ?? done ?? 'Збережено') : done ?? 'Saved');
      onDone?.(data);
      const hasLinks = JSON.stringify(data ?? '').includes('/activate/') || JSON.stringify(data ?? '').includes('/reset/');
      if (hasLinks) { setResult(data); setOpen(true); } else setOpen(false);
      router.refresh();
    } catch (e) { toast('error', (e as Error).message); } finally { setBusy(false); }
  };
  return (
    <>
      <Button variant={variant} size={size} disabled={disabled || busy} className={className} onClick={() => { setResult(null); if (needsModal) { setValues(initial); setOpen(true); } else run(); }}>{label}</Button>
      <Modal open={open} onClose={() => setOpen(false)} title={title ?? (typeof label === 'string' ? label : t.common.confirm)} wide={wide}
        footer={result ? <Button onClick={() => setOpen(false)}>{t.common.close}</Button> : <><Button variant="quiet" onClick={() => setOpen(false)}>{t.common.cancel}</Button><Button variant={variant === 'danger' ? 'danger' : 'primary'} disabled={busy} onClick={run}>{busy ? '…' : t.common.confirm}</Button></>}>
        {result ? <LinksResult data={result} /> : (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(); }}>
            {confirm && <div className="text-sm text-mute">{confirm}</div>}
            {fields?.map((f) => <FieldInput key={f.name} f={f} value={values[f.name]} onChange={(v) => setValues((s) => ({ ...s, [f.name]: v }))} />)}
            <button type="submit" className="hidden" />
          </form>
        )}
      </Modal>
    </>
  );
}

// Inline settings form: renders fields with current values and saves them with one action.
export function SettingsForm({ action, initial, fields, payload = {}, columns = 2, submitLabel }: {
  action: string; initial: Values; fields: FieldDef[]; payload?: Values; columns?: 1 | 2 | 3; submitLabel?: string;
}) {
  const toast = useToast();
  const { t, lang } = useI18n();
  const router = useRouter();
  const [values, setValues] = useState<Values>(initial);
  const [busy, setBusy] = useState(false);
  return (
    <form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true);
      try { await adminAct(action, { ...payload, ...buildPayload(fields, values, initial) }); toast('ok', lang === 'uk' ? 'Збережено' : 'Saved'); router.refresh(); } catch (err) { toast('error', (err as Error).message); } finally { setBusy(false); }
    }}>
      <div className={cx('grid gap-4', columns === 2 && 'sm:grid-cols-2', columns === 3 && 'sm:grid-cols-3')}>
        {fields.map((f) => <div key={f.name} className={cx(f.type === 'textarea' && 'sm:col-span-full')}><FieldInput f={f} value={values[f.name]} onChange={(v) => setValues((s) => ({ ...s, [f.name]: v }))} /></div>)}
      </div>
      <Button type="submit" disabled={busy}>{busy ? '…' : submitLabel ?? t.common.save}</Button>
    </form>
  );
}
