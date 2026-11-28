import { Item, Night } from './types';
import { addDays } from './dates';
import { XP_BATH, XP_COMPLETE, XP_REVIEW } from './data';

export const careItems = (items: Item[]): Item[] => items.filter((i) => i.kind === 'care');

/** 快眠じゅんびは「寝る何分前」が大きい順（早い時刻から） */
export const prepItems = (items: Item[]): Item[] =>
  items.filter((i) => i.kind === 'prep').sort((a, b) => b.offsetMin - a.offsetMin || a.order - b.order);

/** チェック状態から、その夜の集計値を入れ直す */
export function withTotals(n: Night, items: Item[]): Night {
  const care = careItems(items);
  const careDone = care.filter((i) => n.done[i.id]).length;
  return { ...n, careDone, careTotal: care.length, complete: care.length > 0 && careDone === care.length };
}

/** メンテ完了の夜が何夜続いているか。今夜が未完了なら昨夜から数える（今夜のうちは途切れない） */
export function streakOf(nights: Night[], tonight: string): number {
  const done = new Set(nights.filter((n) => n.complete).map((n) => n.key));
  let key = done.has(tonight) ? tonight : addDays(tonight, -1);
  let count = 0;
  while (done.has(key)) {
    count += 1;
    key = addDays(key, -1);
  }
  return count;
}

export function bestStreakOf(nights: Night[]): number {
  const keys = nights.filter((n) => n.complete).map((n) => n.key).sort();
  let best = 0;
  let run = 0;
  let prev = '';
  for (const k of keys) {
    run = prev && addDays(prev, 1) === k ? run + 1 : 1;
    best = Math.max(best, run);
    prev = k;
  }
  return best;
}

export function xpOf(nights: Night[]): number {
  return nights.reduce((sum, n) => sum + (n.complete ? XP_COMPLETE : 0) + (n.bath.took ? XP_BATH : 0) + (n.wake || n.onset ? XP_REVIEW : 0), 0);
}

export interface EffectStats {
  withCount: number;
  withoutCount: number;
  withOnset: number;
  withoutOnset: number;
  withWake: number;
  withoutWake: number;
}

const avg = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/**
 * 条件に合う夜とそうでない夜の、翌朝の評価をくらべる（評価のある夜だけ）。
 * 既定はメンテ完了の夜。お風呂に入った夜の比較にも使う
 */
export function effectOf(nights: Night[], pick: (n: Night) => boolean = (n) => n.complete): EffectStats {
  const rated = nights.filter((n) => n.wake > 0 || n.onset > 0);
  const w = rated.filter(pick);
  const wo = rated.filter((n) => !pick(n));
  const vals = (list: Night[], k: 'onset' | 'wake'): number[] => list.map((n) => n[k]).filter((v) => v > 0);
  return {
    withCount: w.length,
    withoutCount: wo.length,
    withOnset: avg(vals(w, 'onset')),
    withoutOnset: avg(vals(wo, 'onset')),
    withWake: avg(vals(w, 'wake')),
    withoutWake: avg(vals(wo, 'wake')),
  };
}

export interface RecipeStats {
  count: number;
  onset: number;
  wake: number;
}

/** レシピで入った夜の回数と、翌朝の評価の平均 */
export function recipeStatsOf(recipeId: string, nights: Night[]): RecipeStats {
  const mine = nights.filter((n) => n.bath.took && n.bath.recipeId === recipeId);
  return {
    count: mine.length,
    onset: avg(mine.map((n) => n.onset).filter((v) => v > 0)),
    wake: avg(mine.map((n) => n.wake).filter((v) => v > 0)),
  };
}

/** 日付から決まる日替わりの番号 */
export function dailyIndex(key: string, length: number): number {
  let h = 0;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) % 100003;
  return length ? h % length : 0;
}
