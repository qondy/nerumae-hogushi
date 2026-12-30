// 17:00〜翌3:45（日本時間）に15分おきに Vercel Schedules から呼ばれ、就寝前の時間になった人にだけ1晩1通送る。
// vercel.json の schedule/v1beta トリガーで非公開になり、外からは呼べない（合言葉の環境変数は不要）。
import type { Firestore } from 'firebase-admin/firestore';
import { adminDb, pushConfigured, sendToUser, subsOf } from './_push';
import { dueNight, readSettings, reminderBody } from './_reminder';
import type { PrepRow } from './_reminder';

/** 寝ている間に遅れて届かないよう、30分で届かなければあきらめる */
const TTL_SEC = 30 * 60;

/** 今夜の分をまだ送っていなければ印をつける。同じ回が2度届いても1通にするため、送る前につける */
async function claimNight(db: Firestore, uid: string, night: string): Promise<boolean> {
  const ref = db.collection('users').doc(uid).collection('meta').doc('push');
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (snap.get('lastNight') === night) return false;
    tx.set(ref, { lastNight: night }, { merge: true });
    return true;
  });
}

async function remind(db: Firestore, uid: string, now: Date): Promise<number> {
  const user = db.collection('users').doc(uid);
  const settings = readSettings((await user.collection('settings').doc('main').get()).data());
  const night = dueNight(settings, now);
  if (!night) return 0;
  const [itemsSnap, nightSnap, subs] = await Promise.all([
    user.collection('items').get(),
    user.collection('nights').doc(night).get(),
    subsOf(db, uid),
  ]);
  const items: PrepRow[] = itemsSnap.docs.map((d) => ({
    id: d.id,
    kind: String(d.get('kind') ?? ''),
    title: String(d.get('title') ?? ''),
    offsetMin: Number(d.get('offsetMin') ?? 0),
  }));
  const done = (nightSnap.get('done') ?? {}) as Record<string, unknown>;
  const body = reminderBody(settings, items, done);
  if (!body || subs.length === 0) return 0;
  if (!(await claimNight(db, uid, night))) return 0;
  const r = await sendToUser(db, uid, { title: '寝る前夜ほぐし', body, tag: 'bedtime-reminder' }, subs, TTL_SEC);
  if (r.sent === 0 && r.failed > 0) {
    // 1台にも届かなかったら印を消し、次の回でもう一度送る
    await user.collection('meta').doc('push').set({ lastNight: '' }, { merge: true });
  }
  return r.sent;
}

export async function POST(): Promise<Response> {
  if (!pushConfigured()) return Response.json({ error: 'not configured' }, { status: 503 });
  const db = adminDb();
  const now = new Date();
  const snap = await db.collectionGroup('pushSubs').select().get();
  const uids = new Set<string>();
  snap.forEach((d) => {
    const uid = d.ref.parent.parent?.id;
    if (uid) uids.add(uid);
  });
  const total = { users: uids.size, sent: 0, failed: 0 };
  for (const uid of uids) {
    try {
      total.sent += await remind(db, uid, now);
    } catch (err) {
      total.failed += 1;
      console.warn('[push] user failed', err instanceof Error ? err.message : err);
    }
  }
  console.log('[push] remind done', JSON.stringify(total));
  return Response.json(total);
}
