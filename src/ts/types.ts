export type ItemKind = 'care' | 'prep';

/** 夜のメンテ項目（care）と快眠じゅんび項目（prep） */
export interface Item {
  id: string;
  kind: ItemKind;
  title: string;
  /** care: タイマーの秒数（0 はタイマーなし） */
  seconds: number;
  /** prep: 就寝の何分前にやるか */
  offsetMin: number;
  order: number;
  createdAt: number;
}

export interface Settings {
  /** 就寝目標 "HH:MM" */
  bedtime: string;
  /** 通知を就寝の何分前に届けるか */
  notifyMin: number;
}

/** 1夜ぶんの記録。キーは夜の日付（0〜4時台は前日の夜として数える） */
export interface Night {
  key: string;
  done: Record<string, true>;
  /** その夜のメンテ項目がすべて済んだか（保存時点の項目で判定） */
  complete: boolean;
  careDone: number;
  careTotal: number;
  /** 翌朝のふりかえり。0 は未記録、1〜5 */
  onset: number;
  wake: number;
  /** その夜のお風呂 */
  bath: Bath;
}

/** 1夜ぶんのお風呂の記録。temp 0 は未入力 */
export interface Bath {
  took: boolean;
  /** 入った時刻 "HH:MM"（空なら未入力） */
  time: string;
  temp: number;
  min: number;
  additive: string;
  /** 湯のレシピで入ったときのレシピID（なければ ''） */
  recipeId: string;
}

export type GoalKey = 'relax' | 'recover' | 'warm' | 'sleep' | 'refresh';

/** 湯のレシピ：入浴剤・湯温・時間・目的・お供の組み合わせ */
export interface Recipe {
  id: string;
  name: string;
  additive: string;
  temp: number;
  min: number;
  goal: GoalKey;
  extra: string;
  createdAt: number;
}

/** お気に入りの入浴剤 */
export interface Additive {
  id: string;
  name: string;
  category: string;
  createdAt: number;
}
