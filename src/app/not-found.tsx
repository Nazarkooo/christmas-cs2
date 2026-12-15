import { Snowflake } from 'lucide-react';
import { EmptyState, LinkButton, Panel } from '@/components/ui/basic';
import { getDict } from '@/i18n/server';

export default async function NotFound() {
  const { t } = await getDict();
  return <Panel className="mx-auto mt-10 max-w-lg"><EmptyState icon={<Snowflake className="size-8" />} title={t.common.notFound} action={<LinkButton href="/" variant="ghost">{t.common.toHome}</LinkButton>} /></Panel>;
}
