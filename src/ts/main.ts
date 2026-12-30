import { User } from 'firebase/auth';
import { onAuthChange, loginWithGoogle, logout } from './auth';
import { showToast, openOverlay, closeOverlay, textEl, iconEl } from './ui';
import { submitFeedback } from './feedback';
import {
  subscribeSettings, subscribeItems, subscribeNights, saveSettings, createItem, updateItem, deleteItem,
  saveOrder, addItems, saveNight, emptyNight, ItemInput,
  subscribeRecipes, createRecipe, updateRecipe, deleteRecipe, subscribeAdditives, createAdditive, deleteAdditive,
} from './store';
import {
  careItems, prepItems, withTotals, streakOf, bestStreakOf, xpOf, effectOf, dailyIndex, recipeStatsOf, EffectStats,
} from './calc';
import {
  nightKey, addDays, nightLabel, shortLabel, bedtimeOf, clock, durationText, mmss, secondsText, offsetText,
  monthKey, shiftMonth, monthLabel, monthGrid, notifyClock, TIME_RE,
} from './dates';
import {
  SECONDS_OPTIONS, OFFSET_OPTIONS, CARE_TEMPLATE, PREP_TEMPLATE, TIPS, RANKS, ONSET_LABELS, WAKE_LABELS,
  MAX_ITEMS_PER_KIND, DEFAULT_BEDTIME, DEFAULT_NOTIFY_MIN, NOTIFY_OPTIONS,
} from './data';
import { Additive, Bath, Item, ItemKind, Night, Recipe, Settings } from './types';
import {
  BATH_OFFSET_MIN, TEMP_OPTIONS, MIN_OPTIONS, GOALS, EXTRAS, ADDITIVE_CATEGORIES, MAX_RECIPES, MAX_ADDITIVES,
  emptyBath, tempText, bathSummary, goalOf, isGoalKey, randomRecipe, RecipeDraft,
} from './bath';
import { db } from './firebase';
import { forgetPushOnLogout, mountPushPanel } from './webpush';
import { KNOWLEDGE_CATEGORIES, KNOWLEDGE_ENTRIES } from './knowledge';
import { initClickTracking, track } from './analytics';
import { rankOf, renderRankCard, announceRankUp, celebrate, showPopup } from './wakuwaku';

initClickTracking();

// ============================================================
// DOM
// ============================================================
const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const loginScreen = $('login-screen');
const appEl = $('app');
const userInfo = $('user-info');
const userAvatar = $<HTMLImageElement>('user-avatar');
const userName = $('user-name');
const btnGoogleLogin = $<HTMLButtonElement>('btn-google-login');

const loadingEl = $('loading');
const tabButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.tabs__btn'));
const panels = Array.from(document.querySelectorAll<HTMLElement>('.panel'));

const itemOverlay = $('item-modal-overlay');
const itemForm = $<HTMLFormElement>('item-form');
const inputItemTitle = $<HTMLInputElement>('input-item-title');
const inputItemSeconds = $<HTMLSelectElement>('input-item-seconds');
const inputItemOffset = $<HTMLSelectElement>('input-item-offset');
const btnItemDelete = $<HTMLButtonElement>('btn-item-delete');
const btnItemSubmit = $<HTMLButtonElement>('btn-item-submit');

const nightOverlay = $('night-modal-overlay');
const bedtimeOverlay = $('bedtime-modal-overlay');
const inputBedtime = $<HTMLInputElement>('input-bedtime');
const inputBedtimeModal = $<HTMLInputElement>('input-bedtime-modal');

const inputNotifyMin = $<HTMLSelectElement>('input-notify-min');

const confirmOverlay = $('confirm-dialog-overlay');
const btnConfirmOk = $<HTMLButtonElement>('btn-confirm-ok');

const feedbackOverlay = $('feedback-modal-overlay');
const inputFeedbackMessage = $<HTMLTextAreaElement>('input-feedback-message');
const btnFeedbackSend = $<HTMLButtonElement>('btn-feedback-send');

const bathOverlay = $('bath-modal-overlay');
const bathForm = $<HTMLFormElement>('bath-form');
const inputBathRecipe = $<HTMLSelectElement>('input-bath-recipe');
const inputBathTime = $<HTMLInputElement>('input-bath-time');
const inputBathMin = $<HTMLSelectElement>('input-bath-min');
const inputBathTemp = $<HTMLSelectElement>('input-bath-temp');
const inputBathAdditive = $<HTMLInputElement>('input-bath-additive');
const btnBathSubmit = $<HTMLButtonElement>('btn-bath-submit');
const btnBathDelete = $<HTMLButtonElement>('btn-bath-delete');

const recipeOverlay = $('recipe-modal-overlay');
const recipeForm = $<HTMLFormElement>('recipe-form');
const inputRecipeName = $<HTMLInputElement>('input-recipe-name');
const inputRecipeGoal = $<HTMLSelectElement>('input-recipe-goal');
const inputRecipeAdditive = $<HTMLInputElement>('input-recipe-additive');
const inputRecipeTemp = $<HTMLSelectElement>('input-recipe-temp');
const inputRecipeMin = $<HTMLSelectElement>('input-recipe-min');
const inputRecipeExtra = $<HTMLSelectElement>('input-recipe-extra');
const btnRecipeSubmit = $<HTMLButtonElement>('btn-recipe-submit');
const btnRecipeDelete = $<HTMLButtonElement>('btn-recipe-delete');
const btnRecipeReroll = $<HTMLButtonElement>('btn-recipe-reroll');

const additiveForm = $<HTMLFormElement>('additive-form');
const inputAdditiveName = $<HTMLInputElement>('input-additive-name');
const inputAdditiveCategory = $<HTMLSelectElement>('input-additive-category');

const OVERLAYS = [itemOverlay, nightOverlay, bedtimeOverlay, feedbackOverlay, bathOverlay, recipeOverlay];

// ============================================================
// State
// ============================================================
type View = 'tonight' | 'bath' | 'log' | 'items';

interface Timer {
  itemId: string;
  key: string;
  endAt: number;
  interval: number;
}

const state = {
  uid: null as string | null,
  settings: { bedtime: DEFAULT_BEDTIME, notifyMin: DEFAULT_NOTIFY_MIN } as Settings,
  items: [] as Item[],
  nights: new Map<string, Night>(),
  recipes: [] as Recipe[],
  additives: [] as Additive[],
  loaded: { settings: false, items: false, nights: false, recipes: false, additives: false },
  view: 'tonight' as View,
  month: monthKey(nightKey()),
  tonight: nightKey(),
  reviewDraft: { onset: 0, wake: 0 },
  editKind: 'care' as ItemKind,
  editId: null as string | null,
  nightModalKey: null as string | null,
  bathKey: null as string | null,
  recipeEditId: null as string | null,
  knowledgeCat: '' as string,
  timer: null as Timer | null,
  pending: new Set<string>(),
  confirmAction: null as null | (() => Promise<void>),
  unsubscribers: [] as (() => void)[],
};

const isLoaded = (): boolean => Object.values(state.loaded).every(Boolean);
const nightOf = (key: string): Night => state.nights.get(key) ?? emptyNight(key);

// ============================================================
// Helpers
// ============================================================
/** 二重送信を防ぎつつ、失敗時はトーストで知らせる */
async function run(key: string, task: () => Promise<void>, errorMessage: string): Promise<boolean> {
  if (state.pending.has(key)) return false;
  state.pending.add(key);
  renderAll();
  try {
    await task();
    return true;
  } catch (err) {
    console.error(err);
    showToast(errorMessage);
    return false;
  } finally {
    state.pending.delete(key);
    renderAll();
  }
}

const SAVE_ERROR = '保存できませんでした。通信状況を確認してください';

function askConfirm(title: string, text: string, okLabel: string, action: () => Promise<void>): void {
  $('confirm-dialog-title').textContent = title;
  $('confirm-dialog-text').textContent = text;
  btnConfirmOk.textContent = okLabel;
  state.confirmAction = action;
  openOverlay(confirmOverlay);
}

function emptyState(text: string, actionLabel?: string, onAction?: () => void): HTMLElement {
  const box = document.createElement('div');
  box.className = 'empty-state';
  box.appendChild(textEl('p', '', text));
  if (actionLabel && onAction) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn btn--primary empty-state__btn';
    b.textContent = actionLabel;
    b.addEventListener('click', onAction);
    box.appendChild(b);
  }
  return box;
}

function svgIcon(paths: string, size = 20): SVGSVGElement {
  // 開発者が定義した固定のパスだけを使う（ユーザー入力は入れない）
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 64 64');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '4');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of paths.split('|')) {
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', d);
    svg.appendChild(p);
  }
  return svg;
}

const ICON_CHECK = 'M16 33 L27 44 L48 21';
const ICON_PLAY = 'M24 16 L48 32 L24 48 Z';
const ICON_STOP = 'M20 20 H44 V44 H20 Z';

// ============================================================
// Night records
// ============================================================
function writeNight(next: Night): Promise<void> {
  const uid = state.uid;
  if (!uid) return Promise.resolve();
  state.nights.set(next.key, next); // 先に画面へ反映する
  return saveNight(uid, next);
}

function setDone(key: string, item: Item, value: boolean): void {
  const before = nightOf(key);
  if (Boolean(before.done[item.id]) === value) return;
  const done = { ...before.done };
  if (value) done[item.id] = true;
  else delete done[item.id];
  const next = withTotals({ ...before, done }, state.items);
  void run(`night-${key}-${item.id}`, async () => {
    await writeNight(next);
    if (value) track(item.kind === 'care' ? 'care_check' : 'prep_check');
    if (key === state.tonight && !before.complete && next.complete) {
      track('night_complete');
      celebrate();
      const streak = streakOf(Array.from(state.nights.values()), state.tonight);
      showPopup('今夜のメンテ、完了！', `連続 ${streak} 夜目。体がゆるんだら、明かりを落としておやすみなさい。`, 'おやすみなさい');
    }
  }, SAVE_ERROR).then((ok) => {
    if (!ok) { state.nights.set(key, before); renderAll(); }
  });
}

function setRating(key: string, field: 'onset' | 'wake', value: number): void {
  const before = nightOf(key);
  const next = { ...before, [field]: before[field] === value ? 0 : value };
  void run(`rating-${key}`, () => writeNight(next), SAVE_ERROR).then((ok) => {
    if (!ok) { state.nights.set(key, before); renderAll(); }
  });
}

// ============================================================
// Timer
// ============================================================
let wakeLock: { release: () => Promise<void> } | null = null;

async function keepScreenOn(): Promise<void> {
  try {
    const nav = navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
    if (nav.wakeLock && !wakeLock) wakeLock = await nav.wakeLock.request('screen');
  } catch {
    // 画面の点灯維持に失敗してもタイマーは動く
  }
}

function releaseScreen(): void {
  if (!wakeLock) return;
  const lock = wakeLock;
  wakeLock = null;
  lock.release().catch(() => undefined);
}

// iPhoneは振動できないため、終わりは小さなチャイムでも知らせる（音声はタイマー開始のタップで準備する）
let audioCtx: AudioContext | null = null;

function prepareChime(): void {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') void audioCtx.resume();
  } catch {
    audioCtx = null;
  }
}

function playChime(): void {
  const ctx = audioCtx;
  if (!ctx) return;
  try {
    const t0 = ctx.currentTime;
    [880, 660].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = t0 + i * 0.35;
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.12, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.6);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.65);
    });
  } catch {
    // 音が出せなくてもトーストで知らせる
  }
}

function stopTimer(): void {
  if (state.timer) window.clearInterval(state.timer.interval);
  state.timer = null;
  releaseScreen();
}

function startTimer(item: Item): void {
  stopTimer();
  const interval = window.setInterval(tickTimer, 250);
  state.timer = { itemId: item.id, key: state.tonight, endAt: Date.now() + item.seconds * 1000, interval };
  void keepScreenOn();
  prepareChime();
  track('timer_start');
  renderTonight();
}

function tickTimer(): void {
  const t = state.timer;
  if (!t) return;
  const remain = (t.endAt - Date.now()) / 1000;
  const label = document.querySelector<HTMLElement>(`[data-timer-text="${t.itemId}"]`);
  if (label) label.textContent = mmss(remain);
  if (remain > 0) return;
  const item = state.items.find((i) => i.id === t.itemId);
  stopTimer();
  try { navigator.vibrate?.([200, 100, 200]); } catch { /* 振動できない端末もある */ }
  playChime();
  track('timer_done');
  if (item) {
    showToast(`「${item.title}」おわり！`);
    setDone(t.key, item, true);
  }
  renderTonight();
}

// ============================================================
// Render: checklist rows
// ============================================================
interface RowOptions {
  key: string;
  withTimer: boolean;
  prepTime?: Date;
  now?: Date;
}

function checkRow(item: Item, opt: RowOptions): HTMLElement {
  const night = nightOf(opt.key);
  const done = Boolean(night.done[item.id]);
  const row = document.createElement('div');
  row.className = `check-row${done ? ' is-done' : ''}`;

  const main = document.createElement('button');
  main.type = 'button';
  main.className = 'check-row__main';
  main.setAttribute('role', 'checkbox');
  main.setAttribute('aria-checked', String(done));
  main.disabled = state.pending.has(`night-${opt.key}-${item.id}`);
  const box = document.createElement('span');
  box.className = 'check-row__box';
  if (done) box.appendChild(svgIcon(ICON_CHECK, 18));
  main.appendChild(box);

  const body = document.createElement('span');
  body.className = 'check-row__body';
  if (opt.prepTime) body.appendChild(textEl('span', 'check-row__time', clock(opt.prepTime)));
  body.appendChild(textEl('span', 'check-row__title', item.title));
  main.appendChild(body);
  main.addEventListener('click', () => setDone(opt.key, item, !done));
  row.appendChild(main);

  if (opt.prepTime && opt.now) {
    const diffMin = (opt.prepTime.getTime() - opt.now.getTime()) / 60000;
    let cls = 'is-later';
    let text = `あと${durationText(diffMin)}`;
    if (done) { cls = 'is-done'; text = '済み'; }
    else if (diffMin <= 0) { cls = 'is-now'; text = 'いまの時間'; }
    else if (diffMin <= 30) { cls = 'is-soon'; text = 'そろそろ'; }
    row.appendChild(textEl('span', `status-chip ${cls}`, text));
  }

  if (opt.withTimer && item.seconds > 0) {
    const running = state.timer?.itemId === item.id;
    const tb = document.createElement('button');
    tb.type = 'button';
    tb.className = `timer-btn${running ? ' is-running' : ''}`;
    tb.appendChild(svgIcon(running ? ICON_STOP : ICON_PLAY, 14));
    const label = document.createElement('span');
    if (running && state.timer) {
      label.dataset.timerText = item.id;
      label.textContent = mmss((state.timer.endAt - Date.now()) / 1000);
      tb.setAttribute('aria-label', `${item.title}のタイマーを止める`);
    } else {
      label.textContent = secondsText(item.seconds);
      tb.setAttribute('aria-label', `${item.title}のタイマー（${secondsText(item.seconds)}）を始める`);
    }
    tb.appendChild(label);
    tb.addEventListener('click', () => {
      if (running) { stopTimer(); renderTonight(); } else startTimer(item);
    });
    row.appendChild(tb);
  } else if (!opt.prepTime && item.seconds > 0) {
    row.appendChild(textEl('span', 'check-row__meta', secondsText(item.seconds)));
  }
  return row;
}

function renderStars(box: HTMLElement, value: number, labels: string[], onPick: (v: number) => void): void {
  box.replaceChildren();
  for (let v = 1; v <= 5; v += 1) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `star${v <= value ? ' is-on' : ''}`;
    b.textContent = '★';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(v === value));
    b.setAttribute('aria-label', `${v}：${labels[v]}`);
    b.addEventListener('click', () => onPick(v));
    box.appendChild(b);
  }
}

// ============================================================
// Render: 今夜
// ============================================================
function reviewDismissKey(key: string): string {
  return `nerumae-hogushi-review-later-${key}`;
}

function isReviewDismissed(key: string): boolean {
  try { return localStorage.getItem(reviewDismissKey(key)) === '1'; } catch { return false; }
}

function renderReview(): void {
  const card = $('review-card');
  const last = addDays(state.tonight, -1);
  const n = nightOf(last);
  const hasHistory = state.nights.size > 0;
  const show = hasHistory && careItems(state.items).length > 0 && !n.onset && !n.wake && !isReviewDismissed(last);
  card.classList.toggle('hidden', !show);
  if (!show) return;
  $('review-sub').textContent = `${nightLabel(last)}　${n.complete ? 'メンテ完了の夜' : n.careDone ? `メンテ ${n.careDone}/${n.careTotal}` : 'メンテなしの夜'}${n.bath.took ? '・お風呂あり' : ''}`;
  const d = state.reviewDraft;
  renderStars($('review-onset'), d.onset, ONSET_LABELS, (v) => { d.onset = d.onset === v ? 0 : v; renderReview(); });
  renderStars($('review-wake'), d.wake, WAKE_LABELS, (v) => { d.wake = d.wake === v ? 0 : v; renderReview(); });
  $('review-onset-text').textContent = ONSET_LABELS[d.onset] ?? '';
  $('review-wake-text').textContent = WAKE_LABELS[d.wake] ?? '';
  const btn = $<HTMLButtonElement>('btn-review-save');
  btn.disabled = (!d.onset && !d.wake) || state.pending.has(`rating-${last}`);
}

function renderTonight(): void {
  const key = state.tonight;
  const now = new Date();
  const night = withTotals(nightOf(key), state.items);
  const care = careItems(state.items);
  const prep = prepItems(state.items);
  const bed = bedtimeOf(key, state.settings.bedtime);

  renderReview();

  $('night-date').textContent = nightLabel(key);
  $('night-bedtime').textContent = clock(bed);
  const diff = (bed.getTime() - now.getTime()) / 60000;
  const cd = $('night-countdown');
  cd.replaceChildren();
  if (diff > 0) {
    cd.append(textEl('span', 'night-card__small', '就寝まで あと'), textEl('span', 'night-card__big', durationText(diff)));
  } else {
    cd.append(textEl('span', 'night-card__big', 'おやすみの時間です'), textEl('span', 'night-card__small', `就寝時刻から${durationText(-diff)}`));
  }
  const prepDone = prep.filter((i) => night.done[i.id]).length;
  $('night-progress').textContent = care.length
    ? `メンテ ${night.careDone}/${care.length}${prep.length ? `・じゅんび ${prepDone}/${prep.length}` : ''}`
    : 'メンテ項目を登録しましょう';
  $('night-meter').style.width = care.length ? `${Math.round((night.careDone / care.length) * 100)}%` : '0%';
  const streak = streakOf(Array.from(state.nights.values()), key);
  $('night-streak').textContent = streak ? `連続 ${streak} 夜` : '';
  $('complete-banner').classList.toggle('hidden', !night.complete);

  const careList = $('care-list');
  careList.replaceChildren();
  if (!care.length) {
    careList.appendChild(emptyState('ストレッチ・ボディーボードなど、\n毎晩やりたい体のメンテを登録しましょう。', '項目を登録する', () => setView('items')));
  } else {
    care.forEach((i) => careList.appendChild(checkRow(i, { key, withTimer: true })));
  }

  const prepList = $('prep-list');
  prepList.replaceChildren();
  if (!prep.length) {
    prepList.appendChild(emptyState('お風呂・スマホ・明かりなど、\n寝る前にととのえたいことを登録できます。', 'おすすめを入れる', () => addTemplate('prep')));
  } else {
    prep.forEach((i) => prepList.appendChild(checkRow(i, {
      key, withTimer: false, prepTime: new Date(bed.getTime() - i.offsetMin * 60000), now,
    })));
  }

  renderBathCard();
  $('tip-text').textContent = TIPS[dailyIndex(key, TIPS.length)];
}

// ============================================================
// Render: きろく
// ============================================================
function renderLog(): void {
  const nights = Array.from(state.nights.values());
  $('stat-streak').textContent = String(streakOf(nights, state.tonight));
  $('stat-total').textContent = String(nights.filter((n) => n.complete).length);
  $('stat-best').textContent = String(bestStreakOf(nights));

  const rank = rankOf(xpOf(nights), RANKS);
  renderRankCard($('rank-card'), rank, 'メンテ完了の夜 +10・お風呂 +3・翌朝のふりかえり +2');
  announceRankUp('nerumae-hogushi-rank', rank, isLoaded(), 'コツコツ続けた夜のメンテで、ランクが上がりました。');

  $('month-title').textContent = monthLabel(state.month);
  $<HTMLButtonElement>('btn-next-month').disabled = state.month >= monthKey(state.tonight);
  const cal = $('calendar');
  cal.replaceChildren();
  ['日', '月', '火', '水', '木', '金', '土'].forEach((w) => cal.appendChild(textEl('span', 'calendar__week', w)));
  const { lead, keys } = monthGrid(state.month);
  for (let i = 0; i < lead; i += 1) cal.appendChild(document.createElement('span'));
  for (const k of keys) {
    const n = state.nights.get(k);
    const b = document.createElement('button');
    b.type = 'button';
    const any = n && Object.keys(n.done).length > 0;
    const cls = ['calendar__day'];
    if (n?.complete) cls.push('is-complete');
    else if (any) cls.push('is-partial');
    if (k === state.tonight) cls.push('is-today');
    b.className = cls.join(' ');
    b.textContent = String(Number(k.slice(8)));
    if (n && (n.onset || n.wake)) b.appendChild(textEl('span', 'calendar__mark', '★'));
    if (n?.bath.took) b.appendChild(textEl('span', 'calendar__bath', '湯'));
    b.disabled = k > state.tonight;
    b.setAttribute('aria-label', `${shortLabel(k)}${n?.complete ? ' メンテ完了' : any ? ' 一部できた' : ''}${n?.bath.took ? ' お風呂あり' : ''}`);
    b.addEventListener('click', () => openNightModal(k));
    cal.appendChild(b);
  }

  renderEffect($('effect-box'), effectOf(nights), ['メンテした夜', 'しなかった夜'],
    '翌朝のふりかえりがたまると、ここに比較が出ます。\n（メンテ完了の夜と、そうでない夜の評価が1夜ずつ以上必要です）',
    (e) => `評価のある夜：メンテ完了 ${e.withCount}夜／それ以外 ${e.withoutCount}夜`);
  const thisMonth = monthKey(state.tonight);
  const monthBaths = nights.filter((n) => n.bath.took && monthKey(n.key) === thisMonth).length;
  renderEffect($('bath-effect-box'), effectOf(nights, (n) => n.bath.took), ['お風呂に入った夜', '入らなかった夜'],
    `今月のお風呂：${monthBaths}回\n翌朝のふりかえりがたまると、ここに比較が出ます。\n（お風呂に入った夜と入らなかった夜の評価が1夜ずつ以上必要です）`,
    (e) => `今月のお風呂：${monthBaths}回／評価のある夜：入った ${e.withCount}夜・入らなかった ${e.withoutCount}夜`);
}

function renderEffect(box: HTMLElement, e: EffectStats, labels: [string, string], emptyText: string, note: (e: EffectStats) => string): void {
  box.replaceChildren();
  if (!e.withCount || !e.withoutCount) {
    box.appendChild(emptyState(emptyText));
    return;
  }
  const rows: [string, number, number][] = [['寝つき', e.withOnset, e.withoutOnset], ['目覚め', e.withWake, e.withoutWake]];
  for (const [label, w, wo] of rows) {
    const g = document.createElement('div');
    g.className = 'effect-group';
    g.appendChild(textEl('div', 'effect-group__label', label));
    g.appendChild(effectBar(labels[0], w, true));
    g.appendChild(effectBar(labels[1], wo, false));
    box.appendChild(g);
  }
  box.appendChild(textEl('p', 'effect-box__note', note(e)));
}

function effectBar(label: string, value: number, primary: boolean): HTMLElement {
  const row = document.createElement('div');
  row.className = 'effect-bar';
  row.appendChild(textEl('span', 'effect-bar__label', label));
  const track = document.createElement('span');
  track.className = 'effect-bar__track';
  const fill = document.createElement('span');
  fill.className = `effect-bar__fill${primary ? ' is-primary' : ''}`;
  fill.style.width = `${Math.round((value / 5) * 100)}%`;
  track.appendChild(fill);
  row.appendChild(track);
  row.appendChild(textEl('span', 'effect-bar__value', value ? `★${value.toFixed(1)}` : '—'));
  return row;
}

// ============================================================
// Render: 項目
// ============================================================
function editRow(item: Item, index: number, list: Item[]): HTMLElement {
  const row = document.createElement('div');
  row.className = 'edit-row';
  const body = document.createElement('button');
  body.type = 'button';
  body.className = 'edit-row__body';
  body.appendChild(textEl('span', 'edit-row__title', item.title));
  body.appendChild(textEl('span', 'edit-row__meta', item.kind === 'care'
    ? (item.seconds ? `タイマー ${secondsText(item.seconds)}` : 'タイマーなし')
    : offsetText(item.offsetMin)));
  body.setAttribute('aria-label', `「${item.title}」を編集`);
  body.addEventListener('click', () => openItemModal(item.kind, item));
  row.appendChild(body);
  if (item.kind === 'care' && list.length > 1) {
    const move = (dir: -1 | 1): void => {
      const uid = state.uid;
      const j = index + dir;
      if (!uid || j < 0 || j >= list.length) return;
      const ids = list.map((i) => i.id);
      [ids[index], ids[j]] = [ids[j], ids[index]];
      void run('order', () => saveOrder(uid, ids), SAVE_ERROR);
    };
    const up = document.createElement('button');
    up.type = 'button';
    up.className = 'icon-btn';
    up.textContent = '↑';
    up.setAttribute('aria-label', `「${item.title}」を上へ`);
    up.disabled = index === 0 || state.pending.has('order');
    up.addEventListener('click', () => move(-1));
    const down = document.createElement('button');
    down.type = 'button';
    down.className = 'icon-btn';
    down.textContent = '↓';
    down.setAttribute('aria-label', `「${item.title}」を下へ`);
    down.disabled = index === list.length - 1 || state.pending.has('order');
    down.addEventListener('click', () => move(1));
    row.append(up, down);
  }
  return row;
}

function renderItems(): void {
  if (document.activeElement !== inputBedtime) inputBedtime.value = state.settings.bedtime;
  $<HTMLButtonElement>('btn-bedtime-save').disabled = state.pending.has('bedtime');

  const { bedtime, notifyMin } = state.settings;
  const savingNotify = state.pending.has('notify-min');
  if (!inputNotifyMin.options.length) fillSelect(inputNotifyMin, NOTIFY_OPTIONS, (v) => `就寝の${durationText(v)}前`, notifyMin);
  if (!savingNotify) inputNotifyMin.value = String(notifyMin); // 保存に失敗したときは元の値に戻る
  inputNotifyMin.disabled = savingNotify;
  const at = notifyClock(bedtime, notifyMin);
  $('notify-note').textContent = at
    ? `毎晩 ${at} ごろに届きます（15分ほど前後します）。その夜のメンテとじゅんびが済んでいれば届きません。`
    : '通知を届けられるのは17:00〜翌3:30の間です。いまの就寝時刻では届きません。';

  const care = careItems(state.items);
  const careBox = $('care-edit-list');
  careBox.replaceChildren();
  if (!care.length) {
    careBox.appendChild(emptyState('「＋ 追加」から、ストレッチやボディーボードなど\n毎晩やりたいメンテを登録しましょう。', '例を入れる', () => addTemplate('care')));
  } else {
    care.forEach((i, idx) => careBox.appendChild(editRow(i, idx, care)));
  }

  const prep = prepItems(state.items);
  const prepBox = $('prep-edit-list');
  prepBox.replaceChildren();
  if (!prep.length) {
    prepBox.appendChild(emptyState('寝る前にととのえたいことを、就寝の何分前にやるかと一緒に登録します。', 'おすすめを入れる', () => addTemplate('prep')));
  } else {
    prep.forEach((i, idx) => prepBox.appendChild(editRow(i, idx, prep)));
  }
  $<HTMLButtonElement>('btn-add-care').disabled = care.length >= MAX_ITEMS_PER_KIND;
  $<HTMLButtonElement>('btn-add-prep').disabled = prep.length >= MAX_ITEMS_PER_KIND;
}

// ============================================================
// Render: all
// ============================================================
function setView(v: View): void {
  state.view = v;
  if (v === 'log') state.month = monthKey(state.tonight);
  window.scrollTo(0, 0);
  renderAll();
}

function renderAll(): void {
  if (!state.uid) return;
  const ready = isLoaded();
  loadingEl.classList.toggle('hidden', ready);
  tabButtons.forEach((b) => {
    const on = b.dataset.tab === state.view;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-selected', String(on));
  });
  panels.forEach((p) => p.classList.toggle('hidden', !ready || p.dataset.panel !== state.view));
  if (!ready) return;
  if (state.view === 'tonight') renderTonight();
  if (state.view === 'bath') renderBathPanel();
  if (state.view === 'log') renderLog();
  if (state.view === 'items') renderItems();
  if (state.nightModalKey) renderNightModal();
  renderAdditiveDatalist();
}

// ============================================================
// Templates / items
// ============================================================
function addTemplate(kind: ItemKind): void {
  const uid = state.uid;
  if (!uid) return;
  const existing = state.items.filter((i) => i.kind === kind);
  const titles = new Set(existing.map((i) => i.title));
  const inputs: ItemInput[] = kind === 'care'
    ? CARE_TEMPLATE.map((t) => ({ kind, title: t.title, seconds: t.seconds, offsetMin: 0 }))
    : PREP_TEMPLATE.map((t) => ({ kind, title: t.title, seconds: 0, offsetMin: t.offsetMin }));
  const toAdd = inputs.filter((i) => !titles.has(i.title)).slice(0, MAX_ITEMS_PER_KIND - existing.length);
  if (!toAdd.length) return;
  const start = existing.reduce((m, i) => Math.max(m, i.order + 1), 0);
  void run(`template-${kind}`, async () => {
    await addItems(uid, toAdd, start);
    track('template_add', { kind });
    showToast(kind === 'care' ? '例を入れました。名前や時間は自由に変えられます' : 'おすすめを入れました。いらないものは削除できます');
  }, SAVE_ERROR);
}

function fillSelect(sel: HTMLSelectElement, values: number[], label: (v: number) => string, selected: number): void {
  sel.replaceChildren();
  const list = values.includes(selected) ? values : [...values, selected].sort((a, b) => a - b);
  for (const v of list) {
    const o = document.createElement('option');
    o.value = String(v);
    o.textContent = label(v);
    o.selected = v === selected;
    sel.appendChild(o);
  }
}

function openItemModal(kind: ItemKind, item?: Item): void {
  state.editKind = kind;
  state.editId = item?.id ?? null;
  const isCare = kind === 'care';
  $('item-modal-title').textContent = `${isCare ? 'メンテ項目' : '快眠じゅんび'}を${item ? '編集' : '追加'}`;
  inputItemTitle.value = item?.title ?? '';
  inputItemTitle.placeholder = isCare ? '例：ストレッチ、ボディーボード' : '例：スマホを置く';
  $('field-seconds').classList.toggle('hidden', !isCare);
  $('field-offset').classList.toggle('hidden', isCare);
  fillSelect(inputItemSeconds, SECONDS_OPTIONS, (v) => (v ? secondsText(v) : 'タイマーなし'), item?.seconds ?? (item ? 0 : 300));
  fillSelect(inputItemOffset, OFFSET_OPTIONS, offsetText, item?.offsetMin ?? 30);
  btnItemDelete.classList.toggle('hidden', !item);
  openOverlay(itemOverlay);
  inputItemTitle.focus();
}

itemForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const uid = state.uid;
  if (!uid) return;
  const title = inputItemTitle.value.trim();
  if (!title) { showToast('名前を入れてください'); inputItemTitle.focus(); return; }
  const input: ItemInput = {
    kind: state.editKind,
    title,
    seconds: Number(inputItemSeconds.value) || 0,
    offsetMin: Number(inputItemOffset.value) || 0,
  };
  const id = state.editId;
  const sameKind = state.items.filter((i) => i.kind === input.kind);
  if (!id && sameKind.length >= MAX_ITEMS_PER_KIND) { showToast(`登録できるのは${MAX_ITEMS_PER_KIND}件までです`); return; }
  const order = sameKind.reduce((m, i) => Math.max(m, i.order + 1), 0);
  btnItemSubmit.disabled = true;
  void run('item-save', async () => {
    if (id) await updateItem(uid, id, input);
    else {
      await createItem(uid, input, order);
      track('item_create', { kind: input.kind });
    }
    closeOverlay(itemOverlay);
    showToast(id ? '保存しました' : '追加しました');
  }, SAVE_ERROR).finally(() => { btnItemSubmit.disabled = false; });
});

btnItemDelete.addEventListener('click', () => {
  const uid = state.uid;
  const id = state.editId;
  const item = state.items.find((i) => i.id === id);
  if (!uid || !id || !item) return;
  askConfirm('項目を削除しますか？', `「${item.title}」を削除します。これまでの夜の記録は残ります。`, '削除する', async () => {
    const ok = await run('item-delete', () => deleteItem(uid, id), '削除できませんでした。通信状況を確認してください');
    if (ok) {
      if (state.timer?.itemId === id) stopTimer();
      closeOverlay(itemOverlay);
      track('item_delete');
      showToast('削除しました');
    }
  });
});

$('btn-add-care').addEventListener('click', () => openItemModal('care'));
$('btn-add-prep').addEventListener('click', () => openItemModal('prep'));
$('btn-item-close').addEventListener('click', () => closeOverlay(itemOverlay));
$('btn-item-cancel').addEventListener('click', () => closeOverlay(itemOverlay));

// ============================================================
// Bedtime
// ============================================================
function saveBedtime(value: string, onDone?: () => void): void {
  const uid = state.uid;
  if (!uid) return;
  if (!TIME_RE.test(value)) { showToast('時刻を選んでください'); return; }
  void run('bedtime', async () => {
    const next = { ...state.settings, bedtime: value };
    await saveSettings(uid, next);
    state.settings = next;
    track('bedtime_save');
    showToast(`就寝の目標を ${value} にしました`);
    onDone?.();
  }, SAVE_ERROR);
}

$('btn-bedtime-save').addEventListener('click', () => saveBedtime(inputBedtime.value));
$('btn-bedtime').addEventListener('click', () => {
  inputBedtimeModal.value = state.settings.bedtime;
  openOverlay(bedtimeOverlay);
  inputBedtimeModal.focus();
});
$('bedtime-form').addEventListener('submit', (e) => {
  e.preventDefault();
  saveBedtime(inputBedtimeModal.value, () => closeOverlay(bedtimeOverlay));
});
$('btn-bedtime-close').addEventListener('click', () => closeOverlay(bedtimeOverlay));
$('btn-bedtime-cancel').addEventListener('click', () => closeOverlay(bedtimeOverlay));

inputNotifyMin.addEventListener('change', () => {
  const uid = state.uid;
  if (!uid) return;
  const next = { ...state.settings, notifyMin: Number(inputNotifyMin.value) };
  void run('notify-min', async () => {
    await saveSettings(uid, next);
    state.settings = next;
    track('notify_time_save');
    showToast(`就寝の${durationText(next.notifyMin)}前にお知らせします`);
  }, SAVE_ERROR);
});

// ============================================================
// Review
// ============================================================
$('btn-review-save').addEventListener('click', () => {
  const last = addDays(state.tonight, -1);
  const d = state.reviewDraft;
  if (!d.onset && !d.wake) return;
  const before = nightOf(last);
  const next = { ...before, onset: d.onset, wake: d.wake };
  void run(`rating-${last}`, async () => {
    await writeNight(next);
    track('review_save');
    state.reviewDraft = { onset: 0, wake: 0 };
    showToast('昨夜のふりかえりを記録しました');
  }, SAVE_ERROR).then((ok) => {
    if (!ok) { state.nights.set(last, before); renderAll(); }
  });
});

$('btn-review-later').addEventListener('click', () => {
  try { localStorage.setItem(reviewDismissKey(addDays(state.tonight, -1)), '1'); } catch { /* 保存できなくても閉じる */ }
  $('review-card').classList.add('hidden');
});

// ============================================================
// Night modal（過去の夜）
// ============================================================
function openNightModal(key: string): void {
  state.nightModalKey = key;
  renderNightModal();
  openOverlay(nightOverlay);
}

function closeNightModal(): void {
  state.nightModalKey = null;
  closeOverlay(nightOverlay);
}

function renderNightModal(): void {
  const key = state.nightModalKey;
  if (!key) return;
  const n = nightOf(key);
  $('night-modal-title').textContent = nightLabel(key);
  const careBox = $('night-care-list');
  careBox.replaceChildren();
  const care = careItems(state.items);
  if (care.length) care.forEach((i) => careBox.appendChild(checkRow(i, { key, withTimer: false })));
  else careBox.appendChild(textEl('p', 'modal__note', 'メンテ項目がありません'));
  const prepBox = $('night-prep-list');
  prepBox.replaceChildren();
  const prep = prepItems(state.items);
  if (prep.length) prep.forEach((i) => prepBox.appendChild(checkRow(i, { key, withTimer: false })));
  else prepBox.appendChild(textEl('p', 'modal__note', '快眠じゅんびの項目がありません'));
  const bathBox = $('night-bath');
  bathBox.replaceChildren();
  bathBox.appendChild(textEl('span', 'night-bath__text', n.bath.took ? `入った　${bathSummary(n.bath)}` : '記録なし'));
  const bb = document.createElement('button');
  bb.type = 'button';
  bb.className = 'btn btn--ghost btn--sm';
  bb.textContent = n.bath.took ? '編集' : '記録する';
  bb.addEventListener('click', () => openBathModal(key));
  bathBox.appendChild(bb);
  renderStars($('night-onset'), n.onset, ONSET_LABELS, (v) => setRating(key, 'onset', v));
  renderStars($('night-wake'), n.wake, WAKE_LABELS, (v) => setRating(key, 'wake', v));
  $<HTMLButtonElement>('btn-night-clear').disabled = !state.nights.has(key);
}

$('btn-night-close').addEventListener('click', closeNightModal);
$('btn-night-done').addEventListener('click', closeNightModal);
$('btn-night-clear').addEventListener('click', () => {
  const key = state.nightModalKey;
  if (!key) return;
  askConfirm('この夜の記録を消しますか？', `${nightLabel(key)}のチェック・お風呂・ふりかえりをすべて消します。元に戻せません。`, '消す', async () => {
    const before = nightOf(key);
    const ok = await run(`night-clear-${key}`, () => writeNight(emptyNight(key)), '消せませんでした。通信状況を確認してください');
    if (ok) showToast('記録を消しました');
    else { state.nights.set(key, before); renderAll(); }
  });
});

$('btn-prev-month').addEventListener('click', () => { state.month = shiftMonth(state.month, -1); renderLog(); });
$('btn-next-month').addEventListener('click', () => {
  const next = shiftMonth(state.month, 1);
  if (next <= monthKey(state.tonight)) { state.month = next; renderLog(); }
});

// ============================================================
// お風呂（今夜のカード・記録モーダル）
// ============================================================
const pad2 = (n: number): string => String(n).padStart(2, '0');
/** input[type=time] 用の "HH:MM" */
const hhmm = (d: Date): string => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
const recipeOf = (id: string): Recipe | undefined => state.recipes.find((r) => r.id === id);

function writeBath(key: string, bath: Bath, successMessage: string): Promise<boolean> {
  const before = nightOf(key);
  const next: Night = { ...withTotals(before, state.items), bath };
  return run(`bath-${key}`, async () => {
    await writeNight(next);
    track(bath.took ? 'bath_save' : 'bath_clear');
    showToast(successMessage);
  }, SAVE_ERROR).then((ok) => {
    if (!ok) { state.nights.set(key, before); renderAll(); }
    return ok;
  });
}

/** レシピの中身で、いまの時刻に入ったことにしてすぐ記録する */
function quickBath(key: string, r: Recipe): void {
  const time = key === state.tonight ? hhmm(new Date()) : '';
  void writeBath(key, {
    took: true, time, temp: r.temp, min: r.min, additive: r.additive, recipeId: r.id,
  }, `「${r.name}」でお風呂を記録しました`);
}

function renderBathCard(): void {
  const box = $('bath-card');
  box.replaceChildren();
  const key = state.tonight;
  const b = nightOf(key).bath;
  const busy = state.pending.has(`bath-${key}`);
  box.classList.toggle('is-done', b.took);

  if (b.took) {
    const head = document.createElement('div');
    head.className = 'bath-card__head';
    const mark = document.createElement('span');
    mark.className = 'bath-card__check';
    mark.appendChild(svgIcon(ICON_CHECK, 18));
    head.appendChild(mark);
    const body = document.createElement('div');
    body.className = 'bath-card__body';
    body.appendChild(textEl('div', 'bath-card__title', 'お風呂 済み'));
    const summary = bathSummary(b);
    if (summary) body.appendChild(textEl('div', 'bath-card__text', summary));
    const r = recipeOf(b.recipeId);
    if (r) body.appendChild(textEl('div', 'bath-card__recipe', `レシピ：${r.name}`));
    head.appendChild(body);
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'btn btn--ghost btn--sm';
    edit.textContent = '編集';
    edit.disabled = busy;
    edit.addEventListener('click', () => openBathModal(key));
    head.appendChild(edit);
    box.appendChild(head);
    return;
  }

  const bed = bedtimeOf(key, state.settings.bedtime);
  const target = new Date(bed.getTime() - BATH_OFFSET_MIN * 60000);
  const diffMin = (target.getTime() - Date.now()) / 60000;
  const guide = document.createElement('div');
  guide.className = 'bath-card__guide';
  guide.appendChild(textEl('span', 'bath-card__text',
    `目安は就寝の${BATH_OFFSET_MIN}分前（${clock(target)}）ごろ。ぬるめ（38〜40℃）で15分ほど。`));
  let cls = 'is-later';
  let text = `あと${durationText(diffMin)}`;
  if (diffMin <= -BATH_OFFSET_MIN) { cls = 'is-done'; text = '今夜はなしでもOK'; }
  else if (diffMin <= 0) { cls = 'is-now'; text = 'いまの時間'; }
  else if (diffMin <= 30) { cls = 'is-soon'; text = 'そろそろ'; }
  guide.appendChild(textEl('span', `status-chip ${cls}`, text));
  box.appendChild(guide);

  const actions = document.createElement('div');
  actions.className = 'bath-card__actions';
  const main = document.createElement('button');
  main.type = 'button';
  main.className = 'btn btn--primary';
  main.textContent = 'お風呂に入った';
  main.disabled = busy;
  main.addEventListener('click', () => openBathModal(key));
  actions.appendChild(main);
  for (const r of state.recipes.slice(0, 3)) {
    const qb = document.createElement('button');
    qb.type = 'button';
    qb.className = 'btn btn--ghost btn--sm bath-card__quick';
    qb.textContent = `「${r.name}」で入った`;
    qb.disabled = busy;
    qb.addEventListener('click', () => quickBath(key, r));
    actions.appendChild(qb);
  }
  box.appendChild(actions);
}

function fillTextSelect(sel: HTMLSelectElement, options: [string, string][], selected: string): void {
  sel.replaceChildren();
  for (const [value, label] of options) {
    const o = document.createElement('option');
    o.value = value;
    o.textContent = label;
    o.selected = value === selected;
    sel.appendChild(o);
  }
}

function fillBathFields(temp: number, min: number, additive: string): void {
  fillSelect(inputBathTemp, TEMP_OPTIONS, (v) => (v ? tempText(v) : '記録しない'), temp);
  fillSelect(inputBathMin, MIN_OPTIONS, (v) => `${v}分`, min || 15);
  inputBathAdditive.value = additive;
}

function openBathModal(key: string): void {
  state.bathKey = key;
  const b = nightOf(key).bath;
  $('bath-modal-title').textContent = key === state.tonight ? '今夜のお風呂' : `${nightLabel(key)}のお風呂`;
  $('field-bath-recipe').classList.toggle('hidden', !state.recipes.length);
  fillTextSelect(inputBathRecipe, [['', 'レシピを使わない'], ...state.recipes.map((r): [string, string] => [r.id, r.name])],
    b.took && recipeOf(b.recipeId) ? b.recipeId : '');
  if (b.took) {
    inputBathTime.value = b.time;
    fillBathFields(b.temp, b.min, b.additive);
  } else {
    const bed = bedtimeOf(key, state.settings.bedtime);
    inputBathTime.value = key === state.tonight ? hhmm(new Date()) : hhmm(new Date(bed.getTime() - BATH_OFFSET_MIN * 60000));
    fillBathFields(0, 15, '');
  }
  btnBathDelete.classList.toggle('hidden', !b.took);
  openOverlay(bathOverlay);
}

inputBathRecipe.addEventListener('change', () => {
  const r = recipeOf(inputBathRecipe.value);
  if (r) fillBathFields(r.temp, r.min, r.additive);
});

bathForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const key = state.bathKey;
  if (!key || btnBathSubmit.disabled) return;
  const time = inputBathTime.value;
  if (time && !TIME_RE.test(time)) { showToast('時刻を選び直してください'); return; }
  const recipeId = recipeOf(inputBathRecipe.value) ? inputBathRecipe.value : '';
  const bath: Bath = {
    took: true,
    time,
    temp: Number(inputBathTemp.value) || 0,
    min: Number(inputBathMin.value) || 0,
    additive: inputBathAdditive.value.trim(),
    recipeId,
  };
  btnBathSubmit.disabled = true;
  void writeBath(key, bath, 'お風呂を記録しました').then((ok) => {
    btnBathSubmit.disabled = false;
    if (ok) closeOverlay(bathOverlay);
  });
});

btnBathDelete.addEventListener('click', () => {
  const key = state.bathKey;
  if (!key) return;
  askConfirm('お風呂の記録を消しますか？', `${nightLabel(key)}のお風呂の記録を消します。`, '消す', async () => {
    const ok = await writeBath(key, emptyBath(), 'お風呂の記録を消しました');
    if (ok) closeOverlay(bathOverlay);
  });
});
$('btn-bath-close').addEventListener('click', () => closeOverlay(bathOverlay));
$('btn-bath-cancel').addEventListener('click', () => closeOverlay(bathOverlay));

/** 入浴剤の入力候補：お気に入り＋これまでに使ったもの */
function renderAdditiveDatalist(): void {
  const names = new Set(state.additives.map((a) => a.name));
  const nights = Array.from(state.nights.values()).sort((a, b) => (a.key < b.key ? 1 : -1));
  for (const n of nights) {
    if (names.size >= 40) break;
    if (n.bath.additive) names.add(n.bath.additive);
  }
  for (const r of state.recipes) if (r.additive && names.size < 50) names.add(r.additive);
  const list = $('additive-datalist');
  const current = Array.from(list.children).map((o) => (o as HTMLOptionElement).value).join('\n');
  const next = Array.from(names);
  if (current === next.join('\n')) return;
  list.replaceChildren(...next.map((name) => {
    const o = document.createElement('option');
    o.value = name;
    return o;
  }));
}

// ============================================================
// お風呂タブ：湯のレシピ・お気に入りの入浴剤・豆知識
// ============================================================
function renderBathPanel(): void {
  renderRecipes();
  renderAdditives();
  renderKnowledge();
}

function renderRecipes(): void {
  const box = $('recipe-list');
  box.replaceChildren();
  $<HTMLButtonElement>('btn-recipe-new').disabled = state.recipes.length >= MAX_RECIPES;
  $<HTMLButtonElement>('btn-recipe-random').disabled = state.recipes.length >= MAX_RECIPES;
  if (!state.recipes.length) {
    box.appendChild(emptyState('まだレシピがありません。\n「おまかせで組む」で、ひとつ作ってみましょう。'));
    return;
  }
  const nights = Array.from(state.nights.values());
  const tonightTook = nightOf(state.tonight).bath.took;
  for (const r of state.recipes) {
    const card = document.createElement('div');
    card.className = 'recipe-card';
    const body = document.createElement('button');
    body.type = 'button';
    body.className = 'recipe-card__body';
    body.setAttribute('aria-label', `レシピ「${r.name}」を編集`);
    const head = document.createElement('span');
    head.className = 'recipe-card__head';
    head.appendChild(textEl('span', 'recipe-card__name', r.name));
    head.appendChild(textEl('span', 'recipe-card__goal', goalOf(r.goal).label));
    body.appendChild(head);
    const spec = [tempText(r.temp), r.min ? `${r.min}分` : '', r.additive].filter(Boolean).join('・');
    if (spec) body.appendChild(textEl('span', 'recipe-card__spec', spec));
    if (r.extra) body.appendChild(textEl('span', 'recipe-card__extra', `お供：${r.extra}`));
    const st = recipeStatsOf(r.id, nights);
    const stats = st.count
      ? `${st.count}回入った${st.onset ? `・寝つき★${st.onset.toFixed(1)}` : ''}${st.wake ? `・目覚め★${st.wake.toFixed(1)}` : ''}`
      : 'まだ入っていません';
    body.appendChild(textEl('span', 'recipe-card__stats', stats));
    body.addEventListener('click', () => openRecipeModal(r));
    card.appendChild(body);
    const use = document.createElement('button');
    use.type = 'button';
    use.className = 'btn btn--ghost btn--sm recipe-card__use';
    use.textContent = tonightTook ? '今夜は記録済み' : '今夜これで入った';
    use.disabled = tonightTook || state.pending.has(`bath-${state.tonight}`);
    use.addEventListener('click', () => quickBath(state.tonight, r));
    card.appendChild(use);
    box.appendChild(card);
  }
}

function openRecipeModal(r?: Recipe, draft?: RecipeDraft): void {
  state.recipeEditId = r?.id ?? null;
  const d: RecipeDraft = r ?? draft ?? { name: '', additive: '', temp: 39, min: 15, goal: 'sleep', extra: '' };
  $('recipe-modal-title').textContent = r ? 'レシピを編集' : 'レシピを組む';
  inputRecipeName.value = d.name;
  fillTextSelect(inputRecipeGoal, GOALS.map((g): [string, string] => [g.key, g.label]), d.goal);
  inputRecipeAdditive.value = d.additive;
  fillSelect(inputRecipeTemp, TEMP_OPTIONS, (v) => (v ? tempText(v) : 'きめない'), d.temp);
  fillSelect(inputRecipeMin, MIN_OPTIONS, (v) => `${v}分`, d.min || 15);
  const extras = EXTRAS.includes(d.extra) || !d.extra ? EXTRAS : [...EXTRAS, d.extra];
  fillTextSelect(inputRecipeExtra, [['', 'なし'], ...extras.map((x): [string, string] => [x, x])], d.extra);
  updateGoalTip();
  btnRecipeDelete.classList.toggle('hidden', !r);
  btnRecipeReroll.classList.toggle('hidden', !draft || Boolean(r));
  openOverlay(recipeOverlay);
}

function updateGoalTip(): void {
  $('recipe-goal-tip').textContent = goalOf(inputRecipeGoal.value).tip;
}

function openRandomRecipe(): void {
  openRecipeModal(undefined, randomRecipe(state.additives.map((a) => a.name)));
  track('recipe_random');
}

inputRecipeGoal.addEventListener('change', updateGoalTip);
$('btn-recipe-preset').addEventListener('click', () => {
  const g = goalOf(inputRecipeGoal.value);
  fillSelect(inputRecipeTemp, TEMP_OPTIONS, (v) => (v ? tempText(v) : 'きめない'), g.temp);
  fillSelect(inputRecipeMin, MIN_OPTIONS, (v) => `${v}分`, g.min);
});
btnRecipeReroll.addEventListener('click', () => {
  const d = randomRecipe(state.additives.map((a) => a.name));
  openRecipeModal(undefined, { ...d, name: inputRecipeName.value.trim() || d.name });
  track('recipe_reroll');
});
$('btn-recipe-new').addEventListener('click', () => openRecipeModal());
$('btn-recipe-random').addEventListener('click', openRandomRecipe);
$('btn-recipe-close').addEventListener('click', () => closeOverlay(recipeOverlay));
$('btn-recipe-cancel').addEventListener('click', () => closeOverlay(recipeOverlay));

recipeForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const uid = state.uid;
  if (!uid || btnRecipeSubmit.disabled) return;
  const name = inputRecipeName.value.trim();
  if (!name) { showToast('レシピの名前を入れてください'); inputRecipeName.focus(); return; }
  const id = state.recipeEditId;
  if (!id && state.recipes.length >= MAX_RECIPES) { showToast(`レシピは${MAX_RECIPES}件までです`); return; }
  const goal = isGoalKey(inputRecipeGoal.value) ? inputRecipeGoal.value : 'sleep';
  const draft: RecipeDraft = {
    name,
    additive: inputRecipeAdditive.value.trim(),
    temp: Number(inputRecipeTemp.value) || 0,
    min: Number(inputRecipeMin.value) || 0,
    goal,
    extra: inputRecipeExtra.value,
  };
  btnRecipeSubmit.disabled = true;
  void run('recipe-save', async () => {
    if (id) await updateRecipe(uid, id, draft);
    else {
      await createRecipe(uid, draft);
      track('recipe_create', { goal });
    }
    closeOverlay(recipeOverlay);
    showToast(id ? '保存しました' : 'レシピを保存しました');
  }, SAVE_ERROR).finally(() => { btnRecipeSubmit.disabled = false; });
});

btnRecipeDelete.addEventListener('click', () => {
  const uid = state.uid;
  const r = state.recipeEditId ? recipeOf(state.recipeEditId) : undefined;
  if (!uid || !r) return;
  askConfirm('レシピを削除しますか？', `「${r.name}」を削除します。これまでのお風呂の記録は残ります。`, '削除する', async () => {
    const ok = await run('recipe-delete', () => deleteRecipe(uid, r.id), '削除できませんでした。通信状況を確認してください');
    if (ok) {
      closeOverlay(recipeOverlay);
      track('recipe_delete');
      showToast('削除しました');
    }
  });
});

function renderAdditives(): void {
  if (inputAdditiveCategory.options.length <= 1) {
    for (const c of ADDITIVE_CATEGORIES) {
      const o = document.createElement('option');
      o.value = c;
      o.textContent = c;
      inputAdditiveCategory.appendChild(o);
    }
  }
  $<HTMLButtonElement>('btn-additive-add').disabled = state.pending.has('additive-add') || state.additives.length >= MAX_ADDITIVES;
  const box = $('additive-list');
  box.replaceChildren();
  if (!state.additives.length) {
    box.appendChild(emptyState('よく使う入浴剤を登録しておきましょう。'));
    return;
  }
  for (const a of state.additives) {
    const row = document.createElement('div');
    row.className = 'edit-row';
    const body = document.createElement('div');
    body.className = 'edit-row__body';
    body.appendChild(textEl('span', 'edit-row__title', a.name));
    if (a.category) body.appendChild(textEl('span', 'edit-row__meta', a.category));
    row.appendChild(body);
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'icon-btn';
    del.textContent = '×';
    del.setAttribute('aria-label', `「${a.name}」を削除`);
    del.disabled = state.pending.has(`additive-${a.id}`);
    del.addEventListener('click', () => {
      const uid = state.uid;
      if (!uid) return;
      askConfirm('入浴剤を削除しますか？', `「${a.name}」をお気に入りから外します。`, '削除する', async () => {
        const ok = await run(`additive-${a.id}`, () => deleteAdditive(uid, a.id), '削除できませんでした。通信状況を確認してください');
        if (ok) { track('additive_delete'); showToast('削除しました'); }
      });
    });
    row.appendChild(del);
    box.appendChild(row);
  }
}

additiveForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const uid = state.uid;
  if (!uid) return;
  const name = inputAdditiveName.value.trim();
  if (!name) { showToast('入浴剤の名前を入れてください'); inputAdditiveName.focus(); return; }
  if (state.additives.length >= MAX_ADDITIVES) { showToast(`登録できるのは${MAX_ADDITIVES}件までです`); return; }
  if (state.additives.some((a) => a.name === name)) { showToast('同じ名前の入浴剤があります'); return; }
  const category = inputAdditiveCategory.value;
  void run('additive-add', async () => {
    await createAdditive(uid, name, category);
    track('additive_add');
    inputAdditiveName.value = '';
    inputAdditiveCategory.value = '';
    showToast('お気に入りに追加しました');
  }, SAVE_ERROR);
});

function renderKnowledge(): void {
  const filter = $('knowledge-filter');
  filter.replaceChildren();
  for (const cat of ['', ...KNOWLEDGE_CATEGORIES]) {
    const b = document.createElement('button');
    b.type = 'button';
    const on = state.knowledgeCat === cat;
    b.className = `chip${on ? ' is-active' : ''}`;
    b.textContent = cat || 'すべて';
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', String(on));
    b.addEventListener('click', () => {
      state.knowledgeCat = cat;
      track('knowledge_filter');
      renderKnowledge();
    });
    filter.appendChild(b);
  }
  const list = $('knowledge-list');
  list.replaceChildren();
  for (const k of KNOWLEDGE_ENTRIES.filter((x) => !state.knowledgeCat || x.category === state.knowledgeCat)) {
    const d = document.createElement('details');
    d.className = 'knowledge-card';
    const sum = document.createElement('summary');
    sum.className = 'knowledge-card__summary';
    sum.appendChild(iconEl(k.emoji, 'knowledge-card__icon')); // 開発者定義の固定SVG
    const head = document.createElement('span');
    head.className = 'knowledge-card__head';
    head.appendChild(textEl('span', 'knowledge-card__title', k.title));
    head.appendChild(textEl('span', 'knowledge-card__text', k.summary));
    sum.appendChild(head);
    d.appendChild(sum);
    const ul = document.createElement('ul');
    ul.className = 'knowledge-card__points';
    k.points.forEach((p) => ul.appendChild(textEl('li', '', p)));
    d.appendChild(ul);
    list.appendChild(d);
  }
}

// ============================================================
// Tabs / confirm / feedback / auth
// ============================================================
tabButtons.forEach((b) => b.addEventListener('click', () => setView(b.dataset.tab as View)));

function cancelConfirm(): void {
  state.confirmAction = null;
  closeOverlay(confirmOverlay);
}
$('btn-confirm-cancel').addEventListener('click', cancelConfirm);
btnConfirmOk.addEventListener('click', () => {
  const action = state.confirmAction;
  state.confirmAction = null;
  closeOverlay(confirmOverlay);
  if (action) void action();
});

$('feedback-btn').addEventListener('click', () => {
  openOverlay(feedbackOverlay);
  inputFeedbackMessage.focus();
});
$('btn-feedback-close').addEventListener('click', () => closeOverlay(feedbackOverlay));
btnFeedbackSend.addEventListener('click', async () => {
  const message = inputFeedbackMessage.value.trim();
  if (!message) { showToast('内容を入力してください'); return; }
  if (btnFeedbackSend.disabled) return;
  btnFeedbackSend.disabled = true;
  const ok = await submitFeedback(message);
  btnFeedbackSend.disabled = false;
  if (ok) {
    inputFeedbackMessage.value = '';
    closeOverlay(feedbackOverlay);
    showToast('送信しました。ありがとうございます');
  } else {
    showToast('送信できませんでした。時間をおいてお試しください');
  }
});

OVERLAYS.forEach((ov) => {
  ov.addEventListener('click', (e) => {
    if (e.target !== ov) return;
    if (ov === nightOverlay) closeNightModal();
    else closeOverlay(ov);
  });
});
confirmOverlay.addEventListener('click', (e) => { if (e.target === confirmOverlay) cancelConfirm(); });
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (confirmOverlay.classList.contains('is-open')) { cancelConfirm(); return; }
  if (nightOverlay.classList.contains('is-open')) closeNightModal();
  OVERLAYS.forEach(closeOverlay);
});

// 時刻の表示（残り時間・じゅんびの状態）を定期的に更新。夜が切り替わったら全体を描き直す
window.setInterval(() => {
  if (!state.uid || !isLoaded()) return;
  const key = nightKey();
  if (key !== state.tonight) {
    state.tonight = key;
    state.reviewDraft = { onset: 0, wake: 0 };
    renderAll();
  } else if (state.view === 'tonight') {
    renderTonight();
  }
}, 30000);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !state.uid) return;
  state.tonight = nightKey();
  if (state.timer) void keepScreenOn(); // 画面を戻したら点灯維持をかけ直す
  renderAll();
});

btnGoogleLogin.addEventListener('click', async () => {
  if (btnGoogleLogin.disabled) return;
  btnGoogleLogin.disabled = true;
  try {
    await loginWithGoogle();
    track('login');
  } catch (err) {
    console.error(err);
    const code = (err as { code?: string }).code ?? '';
    if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
      showToast('ログインできませんでした。もう一度お試しください');
    }
  } finally {
    btnGoogleLogin.disabled = false;
  }
});

$('btn-logout').addEventListener('click', () => {
  const uid = state.uid;
  if (!uid || state.pending.has('logout')) return;
  state.pending.add('logout');
  // 通信できないときも、ログアウトは3秒で先へ進める
  const cleanup = Promise.race([forgetPushOnLogout(db, uid), new Promise<void>((r) => { window.setTimeout(r, 3000); })]);
  void cleanup.then(() => logout())
    .catch(() => showToast('ログアウトできませんでした'))
    .finally(() => state.pending.delete('logout'));
});

function stopSubscriptions(): void {
  state.unsubscribers.forEach((u) => u());
  state.unsubscribers = [];
}

onAuthChange((user: User | null) => {
  stopSubscriptions();
  stopTimer();
  [...OVERLAYS, confirmOverlay].forEach(closeOverlay);
  state.settings = { bedtime: DEFAULT_BEDTIME, notifyMin: DEFAULT_NOTIFY_MIN };
  state.items = [];
  state.nights = new Map();
  state.recipes = [];
  state.additives = [];
  state.loaded = { settings: false, items: false, nights: false, recipes: false, additives: false };
  state.bathKey = null;
  state.recipeEditId = null;
  state.view = 'tonight';
  state.tonight = nightKey();
  state.month = monthKey(state.tonight);
  state.reviewDraft = { onset: 0, wake: 0 };
  state.nightModalKey = null;

  if (!user) {
    state.uid = null;
    loginScreen.classList.remove('hidden');
    appEl.classList.add('hidden');
    userInfo.classList.add('hidden');
    return;
  }

  state.uid = user.uid;
  loginScreen.classList.add('hidden');
  appEl.classList.remove('hidden');
  userInfo.classList.remove('hidden');
  userName.textContent = user.displayName ?? '';
  if (user.photoURL) userAvatar.src = user.photoURL;
  else userAvatar.removeAttribute('src');
  userAvatar.classList.toggle('hidden', !user.photoURL);
  renderAll();

  const onError = (err: Error): void => {
    console.error(err);
    showToast('データを読み込めませんでした。再読み込みしてください');
  };
  state.unsubscribers.push(
    mountPushPanel({
      box: $('push-box'),
      db,
      user,
      description: '就寝の目標時刻に合わせて、快眠じゅんびを始める時間をお知らせします。',
      onTrack: (name) => track(name),
    }),
    subscribeSettings(user.uid, (s) => { state.settings = s; state.loaded.settings = true; renderAll(); }, onError),
    subscribeItems(user.uid, (items) => {
      state.items = items;
      state.loaded.items = true;
      if (state.timer && !items.some((i) => i.id === state.timer?.itemId)) stopTimer();
      renderAll();
    }, onError),
    subscribeNights(user.uid, (nights) => {
      state.nights = new Map(nights.map((n) => [n.key, n]));
      state.loaded.nights = true;
      renderAll();
    }, onError),
    subscribeRecipes(user.uid, (list) => { state.recipes = list; state.loaded.recipes = true; renderAll(); }, onError),
    subscribeAdditives(user.uid, (list) => { state.additives = list; state.loaded.additives = true; renderAll(); }, onError),
  );
});
