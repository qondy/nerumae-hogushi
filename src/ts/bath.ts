// お風呂まわりの定数と小さな計算（湯活の「湯のレシピ」「お気に入り入浴剤」を夜向けに移植）
import { Bath, GoalKey, Recipe } from './types';

export const MAX_RECIPE_NAME = 24;
export const MAX_RECIPES = 30;
export const MAX_ADDITIVE_NAME = 40;
export const MAX_ADDITIVES = 50;
export const MAX_EXTRA = 40;

/** お風呂の目安：就寝の何分前に入るか */
export const BATH_OFFSET_MIN = 90;

/** 湯温の選択肢（0 は未入力） */
export const TEMP_OPTIONS = [0, 37, 37.5, 38, 38.5, 39, 39.5, 40, 40.5, 41, 41.5, 42, 43];
/** 入浴時間の選択肢（分） */
export const MIN_OPTIONS = [3, 5, 10, 15, 20, 25, 30, 40, 60];

export interface GoalPreset {
  key: GoalKey;
  label: string;
  temp: number;
  min: number;
  tip: string;
}

export const GOALS: GoalPreset[] = [
  { key: 'sleep', label: 'ぐっすり眠る', temp: 39, min: 15, tip: '就寝の1〜2時間前に、ぬるめのお湯で15分ほどが目安です。' },
  { key: 'relax', label: 'リラックス', temp: 39, min: 15, tip: 'ぬるめ（38〜40℃）で15〜20分が目安。ゆっくり力を抜く日に。' },
  { key: 'recover', label: '疲労回復', temp: 40, min: 15, tip: '40℃前後で10〜15分が目安。炭酸系など温浴効果のあるタイプが向いています。' },
  { key: 'warm', label: '温活', temp: 41, min: 10, tip: '41℃前後で10分ほどが目安。寝る直前の熱いお湯は目がさえやすいので早めの時間に。' },
  { key: 'refresh', label: '気分転換', temp: 38, min: 10, tip: 'ぬるめで短め（10分）が目安。香りのよいタイプで気分を切り替えましょう。' },
];

export const goalOf = (key: string): GoalPreset => GOALS.find((g) => g.key === key) ?? GOALS[0];
export const isGoalKey = (v: unknown): v is GoalKey => GOALS.some((g) => g.key === v);

/** お風呂のお供（夜向け） */
export const EXTRAS = [
  '照明を落とす',
  '好きな音楽を小さめにかける',
  '何もせず5分ぼんやり',
  '湯船で手足をグーパー',
  '湯上がりにストレッチ',
  '湯上がりに白湯を一杯',
  'ホットアイマスクをつける',
];

export const ADDITIVE_CATEGORIES = ['炭酸ガス系', '生薬・和漢系', 'エプソムソルト系', 'アロマ・精油系', '保湿系', 'その他'];

export function emptyBath(): Bath {
  return { took: false, time: '', temp: 0, min: 0, additive: '', recipeId: '' };
}

export const tempText = (t: number): string => (t ? `${Number.isInteger(t) ? t : t.toFixed(1)}℃` : '');

/** 記録の要約（例：21:30・40℃・15分・炭酸系） */
export function bathSummary(b: Bath): string {
  return [b.time, tempText(b.temp), b.min ? `${b.min}分` : '', b.additive].filter(Boolean).join('・');
}

export type RecipeDraft = Omit<Recipe, 'id' | 'createdAt'>;

/** 登録した入浴剤からランダムに組む。目的の目安をもとに湯温・時間を少し揺らす */
export function randomRecipe(additives: string[], rand: () => number = Math.random): RecipeDraft {
  const pick = <T>(list: T[]): T => list[Math.floor(rand() * list.length)];
  const goal = pick(GOALS);
  const temps = TEMP_OPTIONS.filter((t) => t && Math.abs(t - goal.temp) <= 1 && t <= 41);
  return {
    name: 'おまかせレシピ',
    additive: additives.length ? pick(additives) : '',
    temp: temps.length ? pick(temps) : goal.temp,
    min: Math.max(5, goal.min + (Math.floor(rand() * 3) - 1) * 5),
    goal: goal.key,
    extra: pick(EXTRAS),
  };
}
