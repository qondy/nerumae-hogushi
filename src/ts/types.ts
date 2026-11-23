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
}
