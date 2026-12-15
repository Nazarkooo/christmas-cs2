// Achievement catalogue + metric computation. Unlocks are derived only from verified (confirmed) data.
import type { PlayerAgg } from './calc';

export type AchievementDef = {
  key: string; nameEn: string; nameUk: string; descEn: string; descUk: string;
  rarity: 'COMMON' | 'RARE' | 'EPIC' | 'LEGENDARY'; xp: number; metric: MetricKey; threshold: number; hidden?: boolean; christmas?: boolean;
};

export type MetricKey = 'kills' | 'clutches' | 'aces' | 'hsKills' | 'awpKills' | 'mvps' | 'underdogWins' | 'correctPredictions'
  | 'exactScoreWins' | 'balance' | 'mapsPlayed' | 'maxAssistsMap' | 'bestHsMap' | 'christmasAces' | 'finalWins';

export const ACHIEVEMENTS: AchievementDef[] = [
  { key: 'first_blood', nameEn: 'First Blood', nameUk: 'Перша кров', descEn: 'Get your first tournament kill', descUk: 'Перший кіл на турнірі', rarity: 'COMMON', xp: 25, metric: 'kills', threshold: 1 },
  { key: 'veteran', nameEn: 'Veteran', nameUk: 'Ветеран', descEn: 'Play 10 maps', descUk: 'Зіграти 10 мап', rarity: 'COMMON', xp: 80, metric: 'mapsPlayed', threshold: 10 },
  { key: 'clutch_master', nameEn: 'Clutch Master', nameUk: 'Майстер клатчів', descEn: 'Win five clutches', descUk: 'Виграти п’ять клатчів', rarity: 'RARE', xp: 150, metric: 'clutches', threshold: 5 },
  { key: 'ace_machine', nameEn: 'Ace Machine', nameUk: 'Машина ейсів', descEn: 'Score two or more aces', descUk: 'Зробити два або більше ейси', rarity: 'EPIC', xp: 200, metric: 'aces', threshold: 2 },
  { key: 'headshot_machine', nameEn: 'Headshot Machine', nameUk: 'Хедшот-машина', descEn: 'Reach 50 headshot kills', descUk: '50 кілів у голову', rarity: 'RARE', xp: 120, metric: 'hsKills', threshold: 50 },
  { key: 'awper_elite', nameEn: 'AWPer Elite', nameUk: 'Еліта AWP', descEn: 'Reach 30 AWP kills', descUk: '30 кілів з AWP', rarity: 'RARE', xp: 150, metric: 'awpKills', threshold: 30 },
  { key: 'mvp', nameEn: 'MVP', nameUk: 'MVP', descEn: 'Be named match MVP', descUk: 'Стати MVP матчу', rarity: 'RARE', xp: 100, metric: 'mvps', threshold: 1 },
  { key: 'underdog', nameEn: 'Underdog', nameUk: 'Андердог', descEn: 'Beat a team the odds favoured by 65%+', descUk: 'Перемогти команду, якій давали 65%+', rarity: 'EPIC', xp: 150, metric: 'underdogWins', threshold: 1 },
  { key: 'prediction_master', nameEn: 'Prediction Master', nameUk: 'Майстер прогнозів', descEn: 'Make ten correct predictions', descUk: 'Десять правильних прогнозів', rarity: 'EPIC', xp: 200, metric: 'correctPredictions', threshold: 10 },
  { key: 'coin_collector', nameEn: 'Coin Collector', nameUk: 'Колекціонер монет', descEn: 'Hold 3,000 AppexCoins', descUk: 'Мати 3 000 AppexCoins', rarity: 'RARE', xp: 100, metric: 'balance', threshold: 3000 },
  { key: 'perfect_match', nameEn: 'Perfect Match', nameUk: 'Ідеальний прогноз', descEn: 'Predict an exact series score', descUk: 'Вгадати точний рахунок серії', rarity: 'RARE', xp: 120, metric: 'exactScoreWins', threshold: 1 },
  { key: 'santas_helper', nameEn: "Santa's Helper", nameUk: 'Помічник Санти', descEn: '10+ assists on a single map', descUk: '10+ асистів за одну мапу', rarity: 'EPIC', xp: 150, metric: 'maxAssistsMap', threshold: 10, hidden: true, christmas: true },
  { key: 'jingle_headshots', nameEn: 'Jingle Headshots', nameUk: 'Дзвіночки хедшотів', descEn: '70%+ headshots on a map with 15+ kills', descUk: '70%+ хедшотів на мапі з 15+ кілами', rarity: 'EPIC', xp: 150, metric: 'bestHsMap', threshold: 70, hidden: true, christmas: true },
  { key: 'christmas_ace', nameEn: 'Christmas Ace', nameUk: 'Різдвяний ейс', descEn: 'Score an ace between 24 and 26 December', descUk: 'Ейс з 24 по 26 грудня', rarity: 'LEGENDARY', xp: 300, metric: 'christmasAces', threshold: 1, hidden: true, christmas: true },
  { key: 'holiday_hero', nameEn: 'Holiday Hero', nameUk: 'Святковий герой', descEn: 'Win the Grand Final', descUk: 'Виграти гранд-фінал', rarity: 'LEGENDARY', xp: 500, metric: 'finalWins', threshold: 1, christmas: true },
];

export type Metrics = Record<MetricKey, number>;

export function baseMetrics(a: PlayerAgg | undefined): Metrics {
  return {
    kills: a?.kills ?? 0, clutches: a?.clutchesWon ?? 0, aces: a?.aces ?? 0, hsKills: a?.hsKills ?? 0, awpKills: a?.awpKills ?? 0,
    mapsPlayed: a?.maps ?? 0, maxAssistsMap: a?.maxAssistsMap ?? 0, bestHsMap: a?.bestHsMap ?? 0,
    mvps: 0, underdogWins: 0, correctPredictions: 0, exactScoreWins: 0, balance: 0, christmasAces: 0, finalWins: 0,
  };
}

export const xpFrom = (a: PlayerAgg | undefined, m: Metrics, achievementXp: number) =>
  (a ? a.maps * 20 + a.mapWins * 30 + a.kills * 2 : 0) + m.mvps * 60 + m.correctPredictions * 15 + achievementXp;
