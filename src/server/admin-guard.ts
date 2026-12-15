import 'server-only';
import { redirect } from 'next/navigation';
import type { Permission } from '@/lib/permissions';
import { getCurrentUser } from './auth/current';

export async function adminPage(p?: Permission) {
  const user = await getCurrentUser();
  if (!user) redirect('/login?next=/admin');
  if (!user.permissions.has('admin.access')) redirect('/');
  return { user, allowed: !p || user.permissions.has(p) };
}
export const tr = (lang: string, en: string, uk: string) => (lang === 'uk' ? uk : en);
