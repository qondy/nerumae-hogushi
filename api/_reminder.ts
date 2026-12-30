// 就寝前の通知を「いま送るか」「何と書くか」を決める計算（通信なし）。時刻はすべて日本時間で考える。
const MIN = 60_000;
const DAY = 86_400_000;
const JST_OFFSET = 9 * 3_600_000;

/** 画面側（src/ts/data.ts）の値とそろえる */
const DEFAULT_BEDTIME = '23:00';
const NOTIFY_OPTIONS = [30, 60, 90, 120];
const DEFAULT_NOTIFY_MIN = 60;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** 予定より少し早い回でも送る（次の回は15分以上あとになるため） */
const EARLY_MIN = 10;
/** 遅れてもここまでなら送る */
const LATE_MIN = 60;

export interface ReminderSettings {
  bedtime: string;
  notifyMin: number;
}

export interface PrepRow {
  id: string;
  kind: string;
  title: string;
  offsetMin: number;
}

export function readSettings(data: Record<string, unknown> | undefined): ReminderSettings {
  const bedtime = data?.bedtime;
  const notifyMin = data?.notifyMin;
  return {
    bedtime: typeof bedtime === 'string' && TIME_RE.test(bedtime) ? bedtime : DEFAULT_BEDTIME,
    notifyMin: typeof notifyMin === 'number' && NOTIFY_OPTIONS.includes(notifyMin) ? notifyMin : DEFAULT_NOTIFY_MIN,
  };
}

/** いまが通知の時間なら、その夜の日付（YYYY-MM-DD・画面の夜の記録と同じキー）。違えば null */
export function dueNight(s: ReminderSettings, now: Date): string | null {
  const jst = now.getTime() + JST_OFFSET; // UTCとして扱うと日本時間の日付・時刻になる
  const today = Math.floor(jst / DAY) * DAY;
  const [h, m] = s.bedtime.split(':').map(Number);
  const mins = h * 60 + m;
  // 正午より前の就寝時刻（0:30など）は、前の日の夜として数える
  const bedOffset = (mins < 12 * 60 ? mins + 1440 : mins) * MIN;
  for (const night of [today - DAY, today]) {
    const bed = night + bedOffset;
    const at = bed - s.notifyMin * MIN;
    if (jst >= at - EARLY_MIN * MIN && jst < Math.min(at + LATE_MIN * MIN, bed)) {
      return new Date(night).toISOString().slice(0, 10);
    }
  }
  return null;
}

/** 通知の本文。その夜のメンテもじゅんびも済んでいれば null（送らない） */
export function reminderBody(s: ReminderSettings, items: PrepRow[], done: Record<string, unknown>): string | null {
  const isDone = (i: PrepRow): boolean => done[i.id] === true;
  if (items.length > 0 && items.every(isDone)) return null;
  const left = items
    .filter((i) => i.kind === 'prep' && i.title && i.offsetMin <= s.notifyMin && !isDone(i))
    .sort((a, b) => b.offsetMin - a.offsetMin);
  const clock = s.bedtime.replace(/^0/, '');
  const lead = `就寝の目標は${clock}です。`;
  if (left.length === 0) return `${lead}そろそろ体をほぐして、ゆったり過ごしましょう。`;
  const shown = left.slice(0, 3).map((i) => `・${i.title.slice(0, 30)}`);
  if (left.length > 3) shown.push(`ほか${left.length - 3}件`);
  return [`${lead}そろそろ快眠じゅんびを始めましょう。`, ...shown].join('\n');
}
