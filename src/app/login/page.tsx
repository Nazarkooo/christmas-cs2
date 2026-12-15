import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/auth-forms';
import { Panel } from '@/components/ui/basic';
import { getDict } from '@/i18n/server';
import { getCurrentUser } from '@/server/auth/current';

export const metadata = { title: 'Log in' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { t } = await getDict();
  if (await getCurrentUser()) redirect('/me');
  const { next } = await searchParams;
  return (
    <Panel frost hud className="mx-auto mt-10 max-w-sm p-6 sm:p-8">
      <h1 className="mb-6 text-2xl font-bold">{t.auth.login}</h1>
      <LoginForm next={next} />
    </Panel>
  );
}
