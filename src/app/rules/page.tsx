// Tournament rules (Регламент). Every number is read from the live settings, so the page never drifts from the site.
import type { Metadata } from 'next';
import { Beer, Check, Coins, Eye, Gift, HeartHandshake, Layers, MessageSquareText, Scale, ShieldCheck, Swords, Target, Trophy, User, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { cx, Panel } from '@/components/ui/basic';
import { fmtNum } from '@/lib/format';
import { DEFAULT_PROPS } from '@/server/props';
import { getSettings } from '@/server/settings';
import { getCurrentTournament } from '@/server/tournament/current';

export const metadata: Metadata = { title: 'Регламент' };

const ALL_SECTIONS = [
  ['who', 'Учасники'], ['signup', 'Реєстрація'], ['format', 'Формат'], ['matches', 'Матчі'], ['growth', 'Більше команд'],
  ['prize', 'Призовий фонд'], ['fans', 'Глядачі'], ['coins', 'AppexCoins'], ['bets', 'Прогнози'], ['props', 'Фан-ставки'],
  ['express', 'Експреси'], ['rewards', 'Нагороди'], ['fair', 'Чесна гра'],
] as const;

function Section({ id, n, icon, title, lead, children }: { id: string; n: number; icon: ReactNode; title: string; lead?: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-32">
      <Panel className="p-5 sm:p-8">
        <div className="mb-5 flex items-start gap-4">
          <span className="nums display grid size-11 flex-none place-items-center rounded-[12px] bg-violet/15 text-lg font-bold text-violet ring-1 ring-violet/30">{String(n).padStart(2, '0')}</span>
          <div className="min-w-0">
            <h2 className="display flex items-center gap-2.5 text-2xl font-semibold text-snow">{icon}{title}</h2>
            {lead && <p className="mt-1.5 max-w-[68ch] text-[15px] text-mute">{lead}</p>}
          </div>
        </div>
        <div className="rules-body space-y-4 text-[15px] leading-relaxed text-snow/85">{children}</div>
      </Panel>
    </section>
  );
}

const Item = ({ children }: { children: ReactNode }) => <li className="flex gap-3"><Check className="mt-1 size-4 flex-none text-win" aria-hidden /><span>{children}</span></li>;
const List = ({ children }: { children: ReactNode }) => <ul className="space-y-2.5">{children}</ul>;
const Fact = ({ k, v, gold }: { k: string; v: ReactNode; gold?: boolean }) => (
  <div className="min-w-0 border-l border-frost/10 pl-4 first:border-l-0 first:pl-0">
    <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-frost/60">{k}</p>
    <p className={cx('nums display mt-1 text-2xl font-bold leading-none', gold ? 'text-gold' : 'text-snow')}>{v}</p>
  </div>
);

export default async function RulesPage() {
  const [s, t] = await Promise.all([getSettings(), getCurrentTournament()]);
  const shop = s.features.rewards;
  const SECTIONS = ALL_SECTIONS.filter(([id]) => shop || id !== 'rewards');
  const ts = t?.settings;
  const n = (v: number) => fmtNum(v, 'uk');
  const rate = s.donations.coinsPerUah;
  const fee = s.prizePool.entryFee, fan = s.donations.spectatorMin;
  const sp = s.prizePool.split;
  const teamCount = ts?.teamCount ?? 6, teamSize = ts?.teamSize ?? s.teamSize;
  const autoLabel: Record<string, string> = { stats: 'зі статистики', score: 'з рахунку', rounds: 'з історії раундів', manual: 'вручну адміном' };
  const examples = [[2.1, 'Сапери: 3+ дефузи'], [1.74, 'Переможець матчу'], [1.45, 'Ганьба: ≤5 кілів']] as const;
  const xOdds = examples.reduce((a, [o]) => a * o, 1);

  return (
    <div className="grid gap-8 lg:grid-cols-[210px_1fr]">
      {/* table of contents */}
      <nav aria-label="Зміст" className="min-w-0 lg:sticky lg:top-32 lg:self-start">
        <p className="mb-3 hidden text-[11px] font-semibold uppercase tracking-[0.12em] text-frost/60 lg:block">Зміст</p>
        <ol className="flex gap-2 overflow-x-auto pb-2 scrollbar-thin lg:flex-col lg:gap-0.5 lg:overflow-visible">
          {SECTIONS.map(([id, label], i) => (
            <li key={id} className="flex-none"><a href={`#${id}`} className="flex items-center gap-2.5 rounded-[8px] px-3 py-1.5 text-sm text-mute transition-colors hover:bg-white/5 hover:text-snow"><span className="nums text-xs text-faint">{String(i + 1).padStart(2, '0')}</span>{label}</a></li>
          ))}
        </ol>
      </nav>

      <div className="min-w-0 space-y-6">
        {/* hero */}
        <div className="relative overflow-hidden rounded-[20px] border border-frost/10 bg-[radial-gradient(80%_120%_at_0%_0%,rgb(121_60_255/0.25),transparent_60%),linear-gradient(180deg,#160f2c,#0f0b1f)] p-6 sm:p-9">
          <p className="text-sm font-semibold text-frost/70">Appexoft Christmas CS2 League</p>
          <h1 className="display mt-2 text-4xl font-bold leading-none text-snow sm:text-6xl">Регламент</h1>
          <p className="mt-4 max-w-[62ch] text-[15px] text-snow/80">Усе, що треба знати перед стартом: хто може грати, як проходять матчі, куди йдуть внески, як працюють AppexCoins, ставки й нагороди. Цифри на цій сторінці беруться з налаштувань сайту — тут завжди актуальна версія.</p>
          <div className="mt-7 grid grid-cols-2 gap-y-5 sm:grid-cols-3 lg:grid-cols-6">
            <Fact k="Реєстрація" v="18.12" />
            <Fact k="Формат" v={`${teamSize}×${teamSize}`} />
            <Fact k="Команд" v={`до ${teamCount}`} />
            <Fact k="Годин у CS2" v={`${n(s.minSteamHours)}+`} />
            <Fact k="Внесок гравця" v={`${n(fee)} ₴`} gold />
            <Fact k="Глядач" v={`${n(fan)} ₴`} gold />
          </div>
        </div>

        <Section id="who" n={1} icon={<ShieldCheck className="size-6 text-win" />} title="Хто може грати" lead="Турнір для команди Appexoft і друзів, які готові грати чесно й з гумором.">
          <List>
            <Item>Кожен гравець має <b>від {n(s.minSteamHours)} годин у CS2</b>. Ми перевіряємо це через Steam; якщо профіль закритий — організатори звіряють вручну (скрін зі Steam).</Item>
            <Item>Обов’язково вказати <b>нікнейм у Discord</b> — там координуємо матчі, лобі й розклад.</Item>
            <Item>Один гравець — одна команда. Заміни можливі лише запасними з заявки й за погодженням з організаторами.</Item>
          </List>
        </Section>

        <Section id="signup" n={2} icon={<Users className="size-6 text-violet" />} title="Реєстрація" lead="Відкривається 18 грудня. Три способи взяти участь:">
          <div className="grid gap-3 md:grid-cols-3">
            {[[User, 'Соло', `Реєструєшся сам. Потрапляєш у пул вільних гравців, і організатори збирають збалансовані склади за годинами та статистикою.`],
              [Users, 'Команда', `Капітан реєструє всіх ${teamSize} гравців одразу: ім’я, нік у CS2, Steam і Discord кожного.`],
              [Eye, 'Глядач', `Не граєш, але вболіваєш: ${shop ? 'акаунт для прогнозів і магазину нагород' : 'акаунт для прогнозів і ставок'}. Внесок від ${n(fan)} ₴ іде на благодійність.`]].map(([Icon, title, text]) => {
              const I = Icon as typeof User;
              return (
                <div key={title as string} className="tile p-4">
                  <I className="size-6 text-violet" aria-hidden />
                  <p className="display mt-3 text-lg font-semibold text-snow">{title as string}</p>
                  <p className="mt-1.5 text-sm text-mute">{text as string}</p>
                </div>
              );
            })}
          </div>
          <List>
            <Item>Гравці отримують посилання для створення пароля після <b>схвалення заявки</b> організаторами. Логін — нік у CS2.</Item>
            <Item>Команда потрапляє в жеребкування лише тоді, коли схвалена і всі гравці основи зробили внесок.</Item>
          </List>
        </Section>

        <Section id="format" n={3} icon={<Swords className="size-6 text-violet" />} title="Формат турніру" lead={`Базово розраховано до ${teamCount} команд. Формат залежить від кількості учасників:`}>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="tile p-4">
              <p className="text-sm font-semibold text-snow">4 команди</p>
              <p className="mt-1 text-sm text-mute">Одна група, кожен з кожним → плей-офф.</p>
              <div className="mt-3 grid grid-cols-4 gap-1.5">{['1', '2', '3', '4'].map((x) => <span key={x} className="nums rounded-[6px] bg-violet/15 py-1.5 text-center text-xs text-violet">#{x}</span>)}</div>
            </div>
            <div className="tile p-4">
              <p className="text-sm font-semibold text-snow">5–6 команд</p>
              <p className="mt-1 text-sm text-mute">Жеребкування на дві групи, кожен з кожним у групі → плей-офф навхрест.</p>
              <div className="mt-3 grid grid-cols-2 gap-3">
                {['A', 'B'].map((g) => <div key={g}><p className="mb-1 text-[11px] font-semibold text-frost/60">Група {g}</p><div className="grid grid-cols-3 gap-1">{[1, 2, 3].map((x) => <span key={x} className="nums rounded-[6px] bg-violet/15 py-1 text-center text-xs text-violet">{g}{x}</span>)}</div></div>)}
              </div>
            </div>
          </div>
          {/* cross bracket */}
          <div className="tile overflow-x-auto p-4">
            <p className="mb-3 text-sm font-semibold text-snow">Плей-офф навхрест</p>
            <svg viewBox="0 0 560 150" className="h-auto w-full min-w-[460px]" role="img" aria-label="A1 проти B2, B1 проти A2, переможці у фіналі, програвші — у матчі за 3 місце">
              <g fontFamily="inherit" fontSize="13" fill="#d6d0ec">
                {[[10, 18, 'A1'], [10, 50, 'B2'], [10, 92, 'B1'], [10, 124, 'A2']].map(([x, y, l]) => <g key={l as string}><rect x={x as number} y={y as number} width="110" height="24" rx="6" fill="rgba(121,60,255,.18)" stroke="rgba(166,106,255,.45)" /><text x={(x as number) + 12} y={(y as number) + 16}>{l as string}</text></g>)}
                <path d="M120 30 H160 V62 H120 M160 46 H200" stroke="rgba(201,229,255,.35)" fill="none" />
                <path d="M120 104 H160 V136 H120 M160 120 H200" stroke="rgba(201,229,255,.35)" fill="none" />
                <rect x="200" y="34" width="120" height="24" rx="6" fill="rgba(255,255,255,.05)" stroke="rgba(201,229,255,.2)" /><text x="212" y="50">Півфінал 1</text>
                <rect x="200" y="108" width="120" height="24" rx="6" fill="rgba(255,255,255,.05)" stroke="rgba(201,229,255,.2)" /><text x="212" y="124">Півфінал 2</text>
                <path d="M320 46 H360 V120 H320 M360 83 H400" stroke="rgba(230,200,143,.5)" fill="none" />
                <rect x="400" y="70" width="150" height="26" rx="6" fill="rgba(230,200,143,.16)" stroke="rgba(230,200,143,.6)" /><text x="414" y="88" fill="#f3dcae">Гранд-фінал</text>
              </g>
            </svg>
            {ts?.thirdPlaceMatch !== false && <p className="mt-2 text-xs text-mute">Програвші півфінали грають <b className="text-snow">матч за 3 місце</b> — воно теж отримує частину призового.</p>}
          </div>
        </Section>

        <Section id="matches" n={4} icon={<Target className="size-6 text-violet" />} title="Матчі">
          <div className="grid gap-3 sm:grid-cols-3">
            {[['Групи', `BO${ts?.groupBo ?? 1}`], ['Плей-офф', `BO${ts?.playoffBo ?? 3}`], ['Гранд-фінал', `BO${ts?.finalBo ?? 3}`]].map(([k, v]) => <div key={k} className="tile p-4"><p className="text-xs text-mute">{k}</p><p className="nums display mt-1 text-2xl font-bold text-snow">{v}</p></div>)}
          </div>
          <div>
            <p className="mb-2 text-sm text-mute">Пул карт</p>
            <div className="flex flex-wrap gap-2">{(ts?.mapPool ?? []).map((m) => <span key={m} className="rounded-[8px] border border-frost/15 bg-white/[0.03] px-3 py-1.5 text-sm text-snow">{m}</span>)}</div>
          </div>
          <List>
            <Item>Матчі граються на <b>FastCup</b>; статистика кожної мапи імпортується на сайт — рейтинги, MVP і ставки рахуються автоматично.</Item>
            <Item>Розклад і лобі — у Discord. Команда, яка не з’явилась без попередження, отримує технічну поразку.</Item>
          </List>
        </Section>

        <Section id="growth" n={5} icon={<Scale className="size-6 text-gold" />} title="Якщо охочих буде більше" lead={`Якщо гравців, які відповідають умовам, набереться більше ніж на ${teamCount} команд — ми збільшимо кількість команд, щоб зіграли всі.`}>
          <div className="overflow-hidden rounded-[12px] border border-frost/10">
            <table className="w-full text-sm">
              <thead className="bg-white/[0.03] text-left text-xs text-mute"><tr><th className="px-4 py-2.5 font-medium">Команд</th><th className="px-4 py-2.5 font-medium">Груповий етап</th><th className="px-4 py-2.5 font-medium">Далі</th></tr></thead>
              <tbody className="divide-y divide-frost/[0.06]">
                <tr><td className="nums px-4 py-2.5 text-snow">4</td><td className="px-4 py-2.5">одна група, всі з усіма</td><td className="px-4 py-2.5">плей-офф</td></tr>
                <tr><td className="nums px-4 py-2.5 text-snow">5–6</td><td className="px-4 py-2.5">дві групи (жеребкування)</td><td className="px-4 py-2.5">плей-офф навхрест</td></tr>
                <tr><td className="nums px-4 py-2.5 text-snow">7–8</td><td className="px-4 py-2.5">дві групи по 4</td><td className="px-4 py-2.5">двоє найкращих з групи → плей-офф</td></tr>
                <tr><td className="nums px-4 py-2.5 text-snow">9+</td><td className="px-4 py-2.5">більше груп або швейцарка</td><td className="px-4 py-2.5">оголосимо окремо</td></tr>
              </tbody>
            </table>
          </div>
          <List>
            <Item>Можуть змінитися формат матчів (BO1/BO3) і розклад, щоб усі встигли зіграти до свят.</Item>
            <Item>Про зміни повідомляємо в Discord і Slack <b>до жеребкування</b>. Після старту турніру регламент не змінюється.</Item>
          </List>
        </Section>

        <Section id="prize" n={6} icon={<Trophy className="size-6 text-gold" />} title="Призовий фонд" lead={`Внески гравців — від ${n(fee)} ₴ — повністю розігруються. Сума на головній оновлюється наживо з банки monobank.`}>
          <div>
            <div className="flex h-10 overflow-hidden rounded-[10px] text-xs font-semibold" role="img" aria-label={`1 місце ${sp.first}%, 2 місце ${sp.second}%, 3 місце ${sp.third}%, MVP ${sp.mvp}%`}>
              {[[sp.first, '1 місце', 'bg-gold text-night'], [sp.second, '2 місце', 'bg-[#cfd6e6] text-night'], [sp.third, '3 місце', 'bg-violet text-night'], [sp.mvp, 'MVP', 'bg-frost text-night']].map(([v, l, c]) => (
                <span key={l as string} className={cx('grid place-items-center border-r-2 border-[#0f0b1f] last:border-r-0', c as string)} style={{ width: `${v}%` }}>{(v as number) >= 12 ? `${l} · ${v}%` : `${v}%`}</span>
              ))}
            </div>
            <p className="mt-3 flex items-center gap-2 text-sm text-gold"><Beer className="size-4" aria-hidden />Чемпіони додатково отримують ящик пива «Різдвяне».</p>
          </div>
          <List>
            <Item>Можна задонатити більше мінімуму — <b>росте призовий фонд</b>, а ти отримуєш більше AppexCoins.</Item>
            <Item><MessageSquareText className="mr-1 inline size-4 text-gold" aria-hidden />У коментарі до донату — <b>прізвище та ім’я</b>, інакше ми не зможемо зарахувати внесок.</Item>
            <Item>MVP турніру визначається за рейтингом за всі зіграні мапи; у спірних випадках вирішують організатори.</Item>
            <Item>Призові виплачуються після гранд-фіналу.</Item>
          </List>
        </Section>

        <Section id="fans" n={7} icon={<HeartHandshake className="size-6 text-win" />} title="Глядачі та благодійність" lead="Вболівати можна не лише в лобі.">
          <List>
            <Item>Глядач реєструється на сайті й одразу отримує акаунт: робить прогнози, збирає експреси{shop ? ', обмінює коїни на нагороди' : ''}.</Item>
            <Item>Внесок глядача — <b>від {n(fan)} ₴</b>. <b>Усі кошти глядачів ідуть на благодійність</b> («{s.prizePool.charityName}») і не потрапляють у призовий фонд.</Item>
            <Item>Скільки глядачі зібрали на благодійність — видно на головній сторінці.</Item>
          </List>
        </Section>

        <Section id="coins" n={8} icon={<Coins className="size-6 text-gold" />} title="AppexCoins" lead={`Кожна внесена гривня — це ${rate} AppexCoins. Більше коїнів — більше шансів забрати нагороду і більше права на помилку: одна невдала ставка не обнулить баланс.`}>
          <div className="overflow-hidden rounded-[12px] border border-frost/10">
            <table className="w-full text-sm">
              <thead className="bg-white/[0.03] text-left text-xs text-mute"><tr><th className="px-4 py-2.5 font-medium">Хто</th><th className="px-4 py-2.5 font-medium">Внесок</th><th className="px-4 py-2.5 text-right font-medium">AppexCoins</th><th className="px-4 py-2.5 font-medium">Куди йдуть гроші</th></tr></thead>
              <tbody className="divide-y divide-frost/[0.06]">
                {[[fan, 'Глядач', 'благодійність'], [fan * 2, 'Глядач', 'благодійність'], [fee, 'Гравець', 'призовий фонд'], [fee * 2, 'Гравець', 'призовий фонд'], [fee * 3, 'Гравець', 'призовий фонд']].map(([uah, who, where], i) => (
                  <tr key={i}><td className="px-4 py-2.5">{who}</td><td className="nums px-4 py-2.5 text-gold">{n(uah as number)} ₴</td><td className="nums px-4 py-2.5 text-right font-semibold text-snow">{n(Math.floor((uah as number) * rate))}</td><td className="px-4 py-2.5 text-mute">{where}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <List>
            <Item>Коїни нараховуються автоматично, щойно організатори підтвердять донат.</Item>
            <Item>AppexCoins — внутрішня валюта турніру. Їх <b>не можна вивести чи обміняти на гроші</b>{shop ? ', лише на нагороди в магазині' : ''}.</Item>
          </List>
        </Section>

        <Section id="bets" n={9} icon={<Target className="size-6 text-violet" />} title="Прогнози">
          <List>
            <Item>Ставки приймаються до початку матчу: від {n(s.minStake)} до {n(s.maxStake)} APC.</Item>
            <Item>Ринки: переможець матчу, точний рахунок серії, переможець кожної мапи, чемпіон турніру і фан-ставки.</Item>
            <Item>Коефіцієнти перших матчів рахуються від годин у CS2, далі — від реальної статистики команд: перемоги, форма, рейтинг, K/D, ADR.</Item>
            <Item>Якщо мапу не зіграно або подію неможливо визначити, ставка повертається.</Item>
          </List>
        </Section>

        <Section id="props" n={10} icon={<Target className="size-6 text-gold" />} title="Фан-ставки" lead={`${DEFAULT_PROPS.length} ринків «Так / Ні» на кожен матч. Майже всі рахуються автоматично з даних FastCup.`}>
          <div className="overflow-hidden rounded-[12px] border border-frost/10">
            <table className="w-full text-sm">
              <thead className="bg-white/[0.03] text-left text-xs text-mute"><tr><th className="px-4 py-2.5 font-medium">Подія</th><th className="px-4 py-2.5 text-right font-medium">Так</th><th className="px-4 py-2.5 text-right font-medium">Ні</th><th className="hidden px-4 py-2.5 font-medium sm:table-cell">Як рахується</th></tr></thead>
              <tbody className="divide-y divide-frost/[0.06]">
                {DEFAULT_PROPS.map((p) => (
                  <tr key={p.key}><td className="px-4 py-2.5 text-snow">{p.titleUk}</td><td className="nums px-4 py-2.5 text-right text-violet">{p.yes.toFixed(2)}</td><td className="nums px-4 py-2.5 text-right text-violet">{p.no.toFixed(2)}</td><td className={cx('hidden px-4 py-2.5 text-xs sm:table-cell', p.auto === 'manual' ? 'text-gold' : 'text-mute')}>{autoLabel[p.auto] ?? p.auto}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-sm text-mute">Коефіцієнти можуть відрізнятися на конкретному матчі. Ніж і Zeus організатори вносять після матчу; якщо даних немає за 24 години — ставки повертаються. Події «з історії раундів» повертаються, якщо мапу внесено вручну без раундів.</p>
        </Section>

        <Section id="express" n={11} icon={<Layers className="size-6 text-violet" />} title="Експреси" lead="Кілька подій в одній ставці — коефіцієнти перемножуються.">
          <List>
            <Item>Від 2 до 6 подій, <b>лише з різних матчів</b>. Дві події з одного матчу в експрес не додаються.</Item>
            <Item>Експрес виграє, якщо зіграли всі події. Повернена подія рахується як 1.00, і експрес живе далі.</Item>
            <Item>Максимальний загальний коефіцієнт — 100.</Item>
          </List>
          <div className="tile p-4">
            <p className="mb-2 text-sm font-semibold text-snow">Приклад</p>
            <ul className="space-y-1 text-sm">{examples.map(([o, l]) => <li key={l} className="flex justify-between gap-4"><span className="text-mute">{l}</span><span className="nums text-violet">{o.toFixed(2)}</span></li>)}</ul>
            <p className="mt-3 flex justify-between border-t border-frost/10 pt-3 text-sm"><span>100 APC × <span className="nums">{xOdds.toFixed(2)}</span></span><b className="nums text-gold">= {n(Math.floor(100 * xOdds))} APC</b></p>
          </div>
        </Section>

        {shop && <Section id="rewards" n={12} icon={<Gift className="size-6 text-gold" />} title="Нагороди">
          <List>
            <Item>Коїни обмінюються на мерч Appexoft, пляшку «Різдвяного» та +1 вихідний.</Item>
            <Item><b>Кожен обмін підтверджують організатори.</b> Якщо обмін відхилено — коїни повертаються.</Item>
            <Item>Алкогольні нагороди — лише для повнолітніх.</Item>
          </List>
        </Section>}

        <Section id="fair" n={shop ? 13 : 12} icon={<ShieldCheck className="size-6 text-win" />} title="Чесна гра">
          <List>
            <Item>Грає зареєстрований гравець зі свого акаунта.</Item>
            <Item>Читерство, гра чужим акаунтом або зловживання багами — дискваліфікація команди.</Item>
            <Item>Спірні ситуації вирішують організатори; їхнє рішення остаточне.</Item>
            <Item>Головне — свято. Поважаємо суперників, жартуємо в чаті, а не токсичимо.</Item>
          </List>
        </Section>
      </div>
    </div>
  );
}
