import { SetPasswordForm } from '@/components/auth-forms';
import { Panel } from '@/components/ui/basic';
import { getDict } from '@/i18n/server';

export const metadata = { title: 'Reset password' };

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { t } = await getDict();
  return (
    <Panel frost hud className="mx-auto mt-10 max-w-sm p-6 sm:p-8">
      <h1 className="mb-2 text-2xl font-bold">{t.auth.resetTitle}</h1>
      <p className="mb-6 text-sm text-mute">{t.auth.activateLead}</p>
      <SetPasswordForm token={token} label={t.auth.setPassword} />
    </Panel>
  );
}
