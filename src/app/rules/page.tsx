// Tournament rules (Регламент). Numbers come from the live settings so the page never drifts from the site.
import type { Metadata } from 'next';
import { Coins, Eye, Gift, HeartHandshake, Layers, Scale, ShieldCheck, Swords, Trophy, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { PageHeader, Panel } from '@/components/ui/basic';
import { getDict } from '@/i18n/server';
import { fmtNum } from '@/lib/format';
import { getSettings } from '@/server/settings';
import { getCurrentTournament } from '@/server/tournament/current';

export const metadata: Metadata = { title: 'Регламент' };

function Section({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <Panel className="p-5 sm:p-7">
      <h2 className="display mb-4 flex items-center gap-3 text-xl font-semibold text-snow">{icon}{title}</h2>
      <div className="space-y-3 text-[15px] leading-relaxed text-snow/85 [&_b]:text-snow [&_li]:pl-1 [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5">{children}</div>
    </Panel>
  );
}

export default async function RulesPage() {
  const { lang } = await getDict();
  const [s, t] = await Promise.all([getSettings(), getCurrentTournament()]);
  const ts = t?.settings;
  const n = (v: number) => fmtNum(v, lang);
  const rate = s.donations.coinsPerUah;
  const fee = s.prizePool.entryFee, fan = s.donations.spectatorMin;
  const sp = s.prizePool.split;
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader title="Регламент турніру" lead="Appexoft Christmas CS2 League — новорічно-різдвяний турнір 5×5 для команди Appexoft. Тут усе: формат, внески, призи, AppexCoins і ставки." />

      <Section icon={<Users className="size-6 text-violet" />} title="Учасники та реєстрація">
        <ul>
          <li>Реєстрація відкривається <b>18 грудня</b>. Можна <b>соло</b> (організатори зберуть склад з вільних гравців) або <b>повною командою з {ts?.teamSize ?? s.teamSize} гравців</b> (реєструє капітан).</li>
          <li>Вимога до кожного гравця — <b>від {n(s.minSteamHours)} годин у CS2</b>, перевіряємо через Steam. Якщо профіль закритий, організатори перевіряють вручну.</li>
          <li>Логін на сайті — нікнейм у CS2. Після схвалення заявки гравець отримує посилання для створення пароля.</li>
          <li>Команда потрапляє в сітку лише після <b>схвалення організаторами</b> і внесків усіх гравців основного складу.</li>
        </ul>
      </Section>

      <Section icon={<Swords className="size-6 text-violet" />} title="Формат">
        <ul>
          <li>Базово турнір розрахований <b>до {ts?.teamCount ?? 6} команд</b>.</li>
          <li><b>4 команди</b> — одна група, всі грають з усіма, далі плей-офф.</li>
          <li><b>5–6 команд</b> — перед першими матчами проводиться <b>жеребкування на дві групи</b>; у групах всі грають з усіма, далі <b>плей-офф навхрест</b>: 1-ше місце групи A проти 2-го групи B і навпаки.</li>
          <li>Групи — <b>BO{ts?.groupBo ?? 1}</b>, плей-офф — <b>BO{ts?.playoffBo ?? 3}</b>, гранд-фінал — <b>BO{ts?.finalBo ?? 3}</b>{ts?.thirdPlaceMatch !== false ? <>, є <b>матч за 3 місце</b></> : null}.</li>
          <li>Пул карт: <b>{(ts?.mapPool ?? []).join(', ')}</b>.</li>
          <li>Матчі граються на FastCup; статистика імпортується на сайт після кожної мапи.</li>
        </ul>
      </Section>

      <Section icon={<Scale className="size-6 text-gold" />} title="Якщо охочих буде більше">
        <p>Якщо гравців, які відповідають умовам, набереться більше ніж на {ts?.teamCount ?? 6} команд, ми <b>збільшимо кількість команд</b> і трохи підлаштуємо регламент, щоб усі встигли зіграти до свят:</p>
        <ul>
          <li><b>7–8 команд</b> — дві групи по 4 команди (жеребкування), всі з усіма в групі, двоє найкращих з кожної групи — у плей-офф навхрест.</li>
          <li><b>Більше 8 команд</b> — більше груп або швейцарська система з плей-офф; точний формат оголосимо окремо.</li>
          <li>Можуть змінитися формат матчів (BO1/BO3) і розклад. Про будь-які зміни повідомимо в Discord і Slack <b>до жеребкування</b> — після старту регламент не змінюється.</li>
          <li>Соло-гравців розподіляємо в команди так, щоб склади були збалансовані за годинами та статистикою.</li>
        </ul>
      </Section>

      <Section icon={<Trophy className="size-6 text-gold" />} title="Внески та призовий фонд">
        <ul>
          <li>Внесок гравця — <b>від {n(fee)} ₴</b>, у банку monobank. Усі внески гравців — це <b>призовий фонд</b>, він повністю розігрується.</li>
          <li>Можна задонатити більше: <b>виростає призовий фонд</b>, а ти отримуєш більше AppexCoins.</li>
          <li>У коментарі до донату обов’язково вказуйте <b>прізвище та ім’я</b> — так ми зараховуємо внесок.</li>
          <li>Розподіл: <b>1 місце — {sp.first}%</b> + ящик пива «Різдвяне», <b>2 місце — {sp.second}%</b>, <b>3 місце — {sp.third}%</b>, <b>MVP турніру — {sp.mvp}%</b>. Сума на сайті оновлюється наживо.</li>
          <li>MVP турніру визначається за статистикою (рейтинг за всі зіграні мапи); при спірних випадках вирішують організатори.</li>
        </ul>
      </Section>

      <Section icon={<Eye className="size-6 text-frost" />} title="Глядачі та благодійність">
        <ul>
          <li>Не граєш, але хочеш вболівати? Реєструйся як <b>глядач</b>: акаунт працює одразу, можна робити прогнози й обмінювати коїни на нагороди.</li>
          <li>Внесок глядача — <b>від {n(fan)} ₴</b>. <b>Усі кошти глядачів ідуть на благодійність</b> («{s.prizePool.charityName}»), у призовий фонд вони не потрапляють.</li>
          <li><HeartHandshake className="mr-1 inline size-4 text-win" />Сума, зібрана глядачами, показується на головній сторінці.</li>
        </ul>
      </Section>

      <Section icon={<Coins className="size-6 text-gold" />} title="AppexCoins">
        <ul>
          <li>Кожна внесена гривня = <b>{rate} AppexCoins</b>: гравець {n(fee)} ₴ → {n(fee * rate)} APC, {n(fee * 2)} ₴ → {n(fee * 2 * rate)} APC; глядач {n(fan)} ₴ → {n(fan * rate)} APC, {n(fan * 2)} ₴ → {n(fan * 2 * rate)} APC.</li>
          <li>Коїни нараховуються автоматично, щойно організатори підтвердять донат.</li>
          <li>Більше коїнів — більше шансів забрати нагороду і більше права на помилку: одна невдала ставка не обнуляє баланс.</li>
          <li>AppexCoins — внутрішня валюта турніру: їх <b>не можна вивести чи обміняти на гроші</b>, лише на нагороди в магазині.</li>
        </ul>
      </Section>

      <Section icon={<Layers className="size-6 text-violet" />} title="Прогнози, фан-ставки та експреси">
        <ul>
          <li>Ставки приймаються до початку матчу. Ставка від {n(s.minStake)} до {n(s.maxStake)} APC.</li>
          <li>Ринки: переможець, точний рахунок, переможець мапи, чемпіон турніру і <b>15 фан-ставок</b> на матч (ейс, 4K, «Ганьба», «Сухар» 13:0, овертайм, пістолетки, ніж, Zeus та інші).</li>
          <li>Коефіцієнти перших матчів рахуються від годин у CS2, далі — від реальної статистики команд.</li>
          <li><b>Експрес</b>: 2–6 подій з <b>різних матчів</b> в одній ставці, коефіцієнти перемножуються. Експрес виграє, якщо зіграли всі події; повернена подія рахується як 1.00.</li>
          <li>Якщо мапу не зіграно або подію неможливо визначити, ставка повертається.</li>
        </ul>
      </Section>

      <Section icon={<Gift className="size-6 text-gold" />} title="Нагороди">
        <ul>
          <li>Коїни обмінюються на мерч Appexoft, пляшку «Різдвяного» та +1 вихідний.</li>
          <li><b>Кожен обмін підтверджують організатори.</b> Якщо обмін відхилено — коїни повертаються.</li>
          <li>Алкогольні нагороди — лише для повнолітніх.</li>
        </ul>
      </Section>

      <Section icon={<ShieldCheck className="size-6 text-win" />} title="Чесна гра">
        <ul>
          <li>Грає зареєстрований гравець зі свого акаунта. Заміни — лише запасними з заявки й за погодженням з організаторами.</li>
          <li>Читерство, буст чужим акаунтом або зловживання багами — дискваліфікація команди.</li>
          <li>Спірні ситуації вирішують організатори; їхнє рішення остаточне.</li>
        </ul>
      </Section>
    </div>
  );
}
