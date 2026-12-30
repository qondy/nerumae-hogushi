const pad = (n: number): string => String(n).padStart(2, '0');

export function dateKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(key: string, n: number): string {
  const d = parseKey(key);
  d.setDate(d.getDate() + n);
  return dateKey(d);
}

/** 夜の区切り：0〜3時台は前日の夜として数える */
export const NIGHT_CUTOFF_HOUR = 4;

export function nightKey(now: Date = new Date()): string {
  const d = new Date(now);
  if (d.getHours() < NIGHT_CUTOFF_HOUR) d.setDate(d.getDate() - 1);
  return dateKey(d);
}

const WEEK = ['日', '月', '火', '水', '木', '金', '土'];

export function nightLabel(key: string): string {
  const d = parseKey(key);
  return `${d.getMonth() + 1}月${d.getDate()}日（${WEEK[d.getDay()]}）の夜`;
}

export function shortLabel(key: string): string {
  const d = parseKey(key);
  return `${d.getMonth() + 1}/${d.getDate()}（${WEEK[d.getDay()]}）`;
}

export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/** その夜の就寝目標の日時。正午より前の時刻（0:30など）は翌日として扱う */
export function bedtimeOf(key: string, bedtime: string): Date {
  const d = parseKey(key);
  const mins = minutesOf(bedtime);
  if (mins < 12 * 60) d.setDate(d.getDate() + 1);
  d.setHours(Math.floor(mins / 60), mins % 60, 0, 0);
  return d;
}

/** 通知の時刻「22:00」。サーバーの送信は 17:00〜翌3:45 だけなので、その外なら null */
export function notifyClock(bedtime: string, notifyMin: number): string | null {
  const m = (minutesOf(bedtime) - notifyMin + 1440) % 1440;
  if (m > 3 * 60 + 30 && m < 17 * 60) return null;
  return `${Math.floor(m / 60)}:${pad(m % 60)}`;
}

export function clock(d: Date): string {
  return `${d.getHours()}:${pad(d.getMinutes())}`;
}

/** 「1時間20分」「35分」 */
export function durationText(totalMin: number): string {
  const m = Math.max(0, Math.round(totalMin));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h && r) return `${h}時間${r}分`;
  if (h) return `${h}時間`;
  return `${r}分`;
}

/** タイマー表示「4:05」 */
export function mmss(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${pad(s % 60)}`;
}

/** 項目の長さ表示「30秒」「5分」「1分30秒」 */
export function secondsText(sec: number): string {
  if (sec < 60) return `${sec}秒`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s ? `${m}分${s}秒` : `${m}分`;
}

export function offsetText(min: number): string {
  return `寝る${durationText(min)}前`;
}

export function monthKey(key: string): string {
  return key.slice(0, 7);
}

export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${y}年${m}月`;
}

/** 月カレンダー用：先頭の空白数と日付キーの配列 */
export function monthGrid(month: string): { lead: number; keys: string[] } {
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const days = new Date(y, m, 0).getDate();
  const keys: string[] = [];
  for (let i = 1; i <= days; i += 1) keys.push(`${month}-${pad(i)}`);
  return { lead: first.getDay(), keys };
}
