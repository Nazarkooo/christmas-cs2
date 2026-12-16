'use client';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CircleAlert, Check } from 'lucide-react';
import { dicts, format, type Dict, type Lang } from '@/i18n/dict';

type I18n = { lang: Lang; t: Dict; f: typeof format };
const I18nCtx = createContext<I18n>({ lang: 'uk', t: dicts.uk, f: format });
export const useI18n = () => useContext(I18nCtx);

type Toast = { id: number; kind: 'ok' | 'error'; text: string };
const ToastCtx = createContext<(kind: Toast['kind'], text: string) => void>(() => undefined);
export const useToast = () => useContext(ToastCtx);

export function Providers({ lang, children }: { lang: Lang; children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((kind: Toast['kind'], text: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-3), { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 6000 : 3500);
  }, []);
  const i18n = useMemo(() => ({ lang, t: dicts[lang], f: format }), [lang]);
  return (
    <I18nCtx.Provider value={i18n}>
      <ToastCtx.Provider value={push}>
        {children}
        <div className="pointer-events-none fixed right-3 top-[5.25rem] z-[80] flex w-[min(calc(100vw-1.5rem),380px)] flex-col gap-2 sm:right-4 lg:top-[7.5rem]" aria-live="polite">
          <AnimatePresence>
            {toasts.map((t) => (
              <motion.div key={t.id} initial={{ opacity: 0, y: 12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8 }}
                className={`panel pointer-events-auto flex items-start gap-3 px-4 py-3 text-sm ${t.kind === 'error' ? 'border-loss/40' : 'border-win/30'}`} role={t.kind === 'error' ? 'alert' : 'status'}>
                {t.kind === 'error' ? <CircleAlert className="mt-0.5 size-4 shrink-0 text-loss" /> : <Check className="mt-0.5 size-4 shrink-0 text-win" />}
                <span>{t.text}</span>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </ToastCtx.Provider>
    </I18nCtx.Provider>
  );
}
