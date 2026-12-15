import { ForgotForm } from '@/components/auth-forms';
import { Panel } from '@/components/ui/basic';
import { getDict } from '@/i18n/server';

export const metadata = { title: 'Reset password' };

export default async function ForgotPage() {
  const { t } = await getDict();
  return (
    <Panel frost className="mx-auto mt-10 max-w-sm p-6 sm:p-8">
      <h1 className="mb-2 text-2xl font-bold">{t.auth.resetTitle}</h1>
      <p className="mb-6 text-sm text-mute">{t.auth.resetLead}</p>
      <ForgotForm />
    </Panel>
  );
}
