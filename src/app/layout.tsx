import type { Metadata, Viewport } from 'next';
import { Snowfall } from '@/components/fx/snowfall';
import { MusicProvider } from '@/components/fx/music';
import { ExpressSlip } from '@/components/express-slip';
import { Header } from '@/components/header';
import { Providers } from '@/components/providers';
import { getLang } from '@/i18n/server';
import { headerData } from '@/server/views';
import './globals.css';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { settings } = await headerData().catch(() => ({ settings: { siteName: 'Appexoft Christmas CS2 League' } }));
  return { title: { default: settings.siteName, template: `%s — ${settings.siteName}` }, description: 'Appexoft internal Counter-Strike 2 tournament: Swiss stage, playoffs, statistics, AppexCoins and rewards.' };
}
export const viewport: Viewport = { themeColor: '#0d0a1a', width: 'device-width', initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  const { user, settings, unread } = await headerData();
  const headerUser = user ? { username: user.username, balance: user.balance, isAdmin: user.permissions.has('admin.access'), nickname: user.player?.nickname ?? null } : null;
  return (
    <html lang={lang}>
      <body className="min-h-dvh">
        <Providers lang={lang}>
          <MusicProvider enabled={settings.musicEnabled} tracks={[...(settings.musicUrl ? [{ title: 'Soundtrack', url: settings.musicUrl }] : []), ...settings.musicTracks]} defaultOn={settings.musicDefaultOn} defaultVolume={settings.musicDefaultVolume}>
            <Snowfall intensity={settings.snowIntensity} />
            <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-violet focus:px-3 focus:py-2 focus:text-night">Skip to content</a>
            <Header siteName={settings.siteName} logoUrl={settings.logoUrl} user={headerUser} unread={unread} features={settings.features} />
            <main id="main" className="relative z-10 mx-auto max-w-[1240px] px-4 pb-24 pt-6 sm:px-6">{children}</main>
            {headerUser && headerUser.balance != null && <ExpressSlip balance={headerUser.balance} limits={{ min: settings.minStake, max: settings.maxStake }} />}
            <footer className="relative z-10 border-t border-frost/[0.06] py-8 text-center text-xs text-faint">
              {settings.companyName} · {settings.siteName}
            </footer>
          </MusicProvider>
        </Providers>
      </body>
    </html>
  );
}
