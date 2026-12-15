import 'server-only';
import { cookies } from 'next/headers';
import { dicts, format, type Lang } from './dict';

export async function getLang(): Promise<Lang> {
  const v = (await cookies()).get('lang')?.value;
  return v === 'en' ? 'en' : 'uk';
}

export async function getDict() {
  const lang = await getLang();
  return { lang, t: dicts[lang], f: format };
}
