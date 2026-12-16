import { AdminAction, SettingsForm } from '@/components/admin/kit';
import { NoAccess } from '@/components/admin/no-access';
import { PageHeader, Panel, SectionTitle } from '@/components/ui/basic';
import { getDict } from '@/i18n/server';
import { adminPage, tr } from '@/server/admin-guard';
import { mailConfigured } from '@/server/mailer';
import { getSettings } from '@/server/settings';

export default async function SettingsAdmin() {
  const { allowed } = await adminPage('settings.manage');
  if (!allowed) return <NoAccess />;
  const { t, lang } = await getDict();
  const s = await getSettings();
  const flat = { ...s, musicUrl: s.musicUrl ?? '', musicTracks: s.musicTracks.map((x) => `${x.title} | ${x.url}`).join('\n'), ...Object.fromEntries(Object.entries(s.features).map(([k, v]) => [`f_${k}`, v])), ...Object.fromEntries(Object.entries(s.notifications).map(([k, v]) => [`n_${k}`, v])) };
  return (
    <div className="space-y-6">
      <PageHeader title={t.admin.settings} />
      <Panel className="p-5">
        <SectionTitle title={tr(lang, 'Prize pool (monobank jar)', 'Призовий фонд (банка monobank)')} sub={tr(lang, 'With MONOBANK_TOKEN in Vercel the total comes from the jar automatically; otherwise it is players marked "fee paid" × entry fee + extra.', 'Якщо у Vercel додано MONOBANK_TOKEN, сума береться з банки автоматично; інакше — гравці з позначкою «Внесок оплачено» × внесок + додатково.')} />
        <SettingsForm action="settings.save" columns={3} initial={{ pp_enabled: s.prizePool.enabled, pp_jar: s.prizePool.jarUrl, pp_fee: s.prizePool.entryFee, pp_goal: s.prizePool.goal, pp_extra: s.prizePool.extra, pp_1: s.prizePool.split.first, pp_2: s.prizePool.split.second, pp_3: s.prizePool.split.third, pp_mvp: s.prizePool.split.mvp, pp_cjar: s.prizePool.charityJarUrl, pp_cname: s.prizePool.charityName, pp_cgoal: s.prizePool.charityGoal }}
          fields={[{ name: 'pp_enabled', label: tr(lang, 'Show prize pool on the site', 'Показувати призовий фонд на сайті'), type: 'checkbox', to: 'prizePool.enabled', cast: 'bool' },
            { name: 'pp_jar', label: tr(lang, 'Jar link (https://send.monobank.ua/jar/…)', 'Посилання на банку (https://send.monobank.ua/jar/…)'), to: 'prizePool.jarUrl' },
            { name: 'pp_fee', label: tr(lang, 'Entry fee per player, UAH', 'Внесок з гравця, ₴'), type: 'number', to: 'prizePool.entryFee', cast: 'number' },
            { name: 'pp_goal', label: tr(lang, 'Goal, UAH (0 = fee × max players)', 'Ціль, ₴ (0 = внесок × макс. гравців)'), type: 'number', to: 'prizePool.goal', cast: 'number' },
            { name: 'pp_extra', label: tr(lang, 'Extra on top, UAH (sponsor)', 'Додатково, ₴ (спонсор)'), type: 'number', to: 'prizePool.extra', cast: 'number' },
            { name: 'pp_1', label: tr(lang, '1st place, %', '1 місце, %'), type: 'number', to: 'prizePool.split.first', cast: 'number' },
            { name: 'pp_2', label: tr(lang, '2nd place, %', '2 місце, %'), type: 'number', to: 'prizePool.split.second', cast: 'number' },
            { name: 'pp_3', label: tr(lang, '3rd place, %', '3 місце, %'), type: 'number', to: 'prizePool.split.third', cast: 'number' },
            { name: 'pp_mvp', label: 'MVP, %', type: 'number', to: 'prizePool.split.mvp', cast: 'number' },
            { name: 'pp_cjar', label: tr(lang, 'Charity jar link (spectators)', 'Банка для благодійності (глядачі)'), to: 'prizePool.charityJarUrl' },
            { name: 'pp_cname', label: tr(lang, 'Charity name (shown on the site)', 'Назва благодійного збору (на сайті)'), to: 'prizePool.charityName' },
            { name: 'pp_cgoal', label: tr(lang, 'Charity goal, UAH (0 = jar goal)', 'Ціль благодійності, ₴ (0 = ціль банки)'), type: 'number', to: 'prizePool.charityGoal', cast: 'number' }]} />
      </Panel>
      <Panel className="p-5">
        <SectionTitle title={tr(lang, 'Donations → AppexCoins', 'Внески → AppexCoins')} sub={tr(lang, 'Organisers enter each donation (Players / Spectators pages); coins are credited automatically.', 'Організатори вносять кожен донат (сторінки «Гравці» / «Глядачі»), коїни нараховуються автоматично.')} />
        <SettingsForm action="settings.save" columns={3} initial={{ d_rate: s.donations.coinsPerUah, d_fan: s.donations.spectatorMin, d_on: s.donations.spectatorsEnabled }}
          fields={[{ name: 'd_rate', label: tr(lang, 'AppexCoins per 1 UAH', 'AppexCoins за 1 ₴'), type: 'number', step: 0.5, to: 'donations.coinsPerUah', cast: 'number' },
            { name: 'd_fan', label: tr(lang, 'Spectator minimum, UAH', 'Мінімум для глядача, ₴'), type: 'number', to: 'donations.spectatorMin', cast: 'number' },
            { name: 'd_on', label: tr(lang, 'Spectator sign-up open', 'Реєстрація глядачів відкрита'), type: 'checkbox', to: 'donations.spectatorsEnabled', cast: 'bool' }]} />
      </Panel>
      <Panel className="p-5">
        <SectionTitle title={tr(lang, 'Branding & registration', 'Бренд і реєстрація')} />
        <SettingsForm action="settings.save" initial={flat} columns={3}
          fields={[{ name: 'siteName', label: tr(lang, 'Tournament name', 'Назва турніру') }, { name: 'companyName', label: tr(lang, 'Company', 'Компанія') }, { name: 'logoUrl', label: tr(lang, 'Logo', 'Логотип'), type: 'image' },
            { name: 'registrationOpen', label: tr(lang, 'Registration open', 'Реєстрація відкрита'), type: 'checkbox', cast: 'bool' }, { name: 'minSteamHours', label: tr(lang, 'Minimum CS2 hours', 'Мінімум годин у CS2'), type: 'number', cast: 'number' },
            { name: 'teamSize', label: tr(lang, 'Team size', 'Розмір команди'), type: 'number', cast: 'number' }]} />
      </Panel>
      <Panel className="p-5">
        <SectionTitle title={tr(lang, 'Atmosphere', 'Атмосфера')} sub={tr(lang, 'Browsers allow sound only after a click, so music starts on the first click/tap. Visitors can mute it; the choice is remembered.', 'Браузери дозволяють звук лише після кліку, тож музика стартує з першого кліку. Відвідувач може вимкнути — вибір запам’ятовується.')} />
        <SettingsForm action="settings.save" initial={flat} columns={3}
          fields={[{ name: 'musicEnabled', label: tr(lang, 'Christmas soundtrack', 'Різдвяна музика'), type: 'checkbox', cast: 'bool' },
            { name: 'musicDefaultOn', label: tr(lang, 'On by default (starts at the first click)', 'Увімкнена за замовчуванням (стартує з першого кліку)'), type: 'checkbox', cast: 'bool' },
            { name: 'musicTracks', label: tr(lang, 'Playlist: one track per line, "Title | https://…mp3". Empty = Shchedryk, 1922 Ukrainian recording. Use only tracks you have the right to play.', 'Плейлист: по треку на рядок, «Назва | https://…mp3». Порожньо = «Щедрик» українською (запис 1922 року). Лише треки, на які є права.'), type: 'textarea', cast: 'tracks' },
            { name: 'musicDefaultVolume', label: tr(lang, 'Default volume (0–1)', 'Гучність за замовчуванням (0–1)'), type: 'number', step: 0.05, cast: 'number' },
            { name: 'snowIntensity', label: tr(lang, 'Snowfall', 'Сніг'), type: 'select', options: ['off', 'low', 'medium', 'high'].map((x) => ({ value: x, label: x })) }]} />
      </Panel>
      <Panel className="p-5">
        <SectionTitle title={tr(lang, 'Features', 'Функції')} />
        <SettingsForm action="settings.save" initial={flat} columns={3}
          fields={Object.keys(s.features).map((k) => ({ name: `f_${k}`, label: k, type: 'checkbox' as const, to: `features.${k}`, cast: 'bool' as const }))} />
      </Panel>
      <Panel className="p-5">
        <SectionTitle title={tr(lang, 'Awards rules', 'Правила номінацій')} />
        <SettingsForm action="settings.save" initial={{ ...s.awards }} columns={3}
          fields={[{ name: 'minMapsShare', label: tr(lang, 'Min share of maps to qualify (0–1)', 'Мін. частка мап для рейтингу (0–1)'), type: 'number', step: 0.05, to: 'awards.minMapsShare', cast: 'number' }, { name: 'headshotMinKills', label: tr(lang, 'Headshot award: min kills', 'Хедшоти: мін. кілів'), type: 'number', to: 'awards.headshotMinKills', cast: 'number' }, { name: 'awpMinKills', label: tr(lang, 'AWP award: min AWP kills', 'AWP: мін. кілів'), type: 'number', to: 'awards.awpMinKills', cast: 'number' }]} />
      </Panel>
      <Panel className="p-5">
        <SectionTitle title={tr(lang, 'Notifications', 'Сповіщення')} sub={mailConfigured() ? tr(lang, 'E-mail delivery is configured (SMTP_URL).', 'Пошту налаштовано (SMTP_URL).') : tr(lang, 'E-mail is not configured: activation links are shown to the approving admin to send privately.', 'Пошту не налаштовано: посилання активації показуються адміну для приватної передачі.')} />
        <SettingsForm action="settings.save" initial={flat} columns={2}
          fields={[{ name: 'n_emailOnboarding', label: tr(lang, 'E-mail onboarding links', 'Надсилати посилання поштою'), type: 'checkbox', to: 'notifications.emailOnboarding', cast: 'bool' }, { name: 'n_matchReminders', label: tr(lang, 'Match reminders', 'Нагадування про матчі'), type: 'checkbox', to: 'notifications.matchReminders', cast: 'bool' }]} />
        <div className="mt-5 border-t border-frost/[0.06] pt-4">
          <AdminAction action="notifications.broadcast" label={tr(lang, 'Send announcement to everyone', 'Надіслати оголошення всім')} fields={[{ name: 'title', label: tr(lang, 'Title', 'Заголовок'), required: true }, { name: 'body', label: tr(lang, 'Text', 'Текст'), type: 'textarea' }, { name: 'link', label: tr(lang, 'Link (optional, e.g. /matches)', 'Посилання (необов’язково)') }]} initial={{ title: '', body: '', link: '' }} done="Sent" />
        </div>
      </Panel>
    </div>
  );
}
