'use client';
import { CircleAlert } from 'lucide-react';
import { Button, EmptyState, Panel } from '@/components/ui/basic';
import { useI18n } from '@/components/providers';

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const { t } = useI18n();
  return <Panel className="mx-auto mt-10 max-w-lg"><EmptyState icon={<CircleAlert className="size-8 text-loss" />} title={t.common.errorTitle} action={<Button variant="ghost" onClick={reset}>{t.common.retry}</Button>}>{t.errors.generic}</EmptyState></Panel>;
}
