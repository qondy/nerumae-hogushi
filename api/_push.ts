// Web Push の共通処理・サーバー側（Vercel 関数）。ファイル名が _ で始まるので、これ自体は URL にならない。
// 必要な環境変数（Vercel の Settings → Environment Variables、Production）
//   VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY … `npx web-push generate-vapid-keys` で作る（全アプリ同じでよい）
//   FIREBASE_SERVICE_ACCOUNT … そのアプリの Firebase のサービスアカウント鍵（JSON 1行まるごと）。Git には入れない
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import type { Firestore } from 'firebase-admin/firestore';
import webpush from 'web-push';

export interface Req {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
}

export interface Res {
  status(code: number): Res;
  json(body: unknown): void;
  setHeader(name: string, value: string): void;
}

export interface PushMessage {
  title: string;
  body: string;
  /** タップで開くページ（同じサイトのパス）。省略でトップ */
  url?: string;
  /** 同じ tag の通知は上書きされる */
  tag?: string;
}

export interface StoredSub {
  id: string;
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

function env(name: string): string {
  return (process.env[name] ?? '').trim();
}

export function pushConfigured(): boolean {
  return Boolean(env('VAPID_PUBLIC_KEY') && env('VAPID_PRIVATE_KEY') && env('FIREBASE_SERVICE_ACCOUNT'));
}

function adminInit(): void {
  if (getApps().length > 0) return;
  initializeApp({ credential: cert(JSON.parse(env('FIREBASE_SERVICE_ACCOUNT'))) });
}

export function adminDb(): Firestore {
  adminInit();
  return getFirestore();
}

function setupVapid(): void {
  const site = env('VERCEL_PROJECT_PRODUCTION_URL');
  const subject = env('VAPID_SUBJECT') || (site ? `https://${site}` : 'https://vercel.com');
  webpush.setVapidDetails(subject, env('VAPID_PUBLIC_KEY'), env('VAPID_PRIVATE_KEY'));
}

function bearer(req: Req): string {
  const raw = req.headers.authorization ?? req.headers.Authorization;
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value && value.startsWith('Bearer ') ? value.slice(7) : '';
}

export async function subsOf(db: Firestore, uid: string): Promise<StoredSub[]> {
  const snap = await db.collection('users').doc(uid).collection('pushSubs').get();
  const subs: StoredSub[] = [];
  snap.forEach((d) => {
    const data = d.data();
    if (typeof data.endpoint === 'string' && typeof data.keys?.p256dh === 'string' && typeof data.keys?.auth === 'string') {
      subs.push({ id: d.id, endpoint: data.endpoint, keys: { p256dh: data.keys.p256dh, auth: data.keys.auth } });
    }
  });
  return subs;
}

/** 1人の全端末に送る。もう使えない購読（404/410）は消す */
export async function sendToUser(db: Firestore, uid: string, msg: PushMessage, subs?: StoredSub[], ttlSec = 12 * 3600): Promise<{ sent: number; removed: number; failed: number }> {
  setupVapid();
  const list = subs ?? (await subsOf(db, uid));
  const result = { sent: 0, removed: 0, failed: 0 };
  const payload = JSON.stringify(msg);
  await Promise.all(
    list.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, payload, { TTL: ttlSec });
        result.sent += 1;
      } catch (err) {
        const code = (err as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) {
          await db.collection('users').doc(uid).collection('pushSubs').doc(s.id).delete().catch(() => undefined);
          result.removed += 1;
        } else {
          result.failed += 1;
          console.warn('[push] send failed', code);
        }
      }
    }),
  );
  return result;
}

/** ログイン中の本人の端末にテスト通知を送る（Firebase の ID トークンで本人確認） */
export async function runTest(req: Req, res: Res, msg: PushMessage): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'method not allowed' });
    return;
  }
  if (!pushConfigured()) {
    res.status(503).json({ error: 'not configured' });
    return;
  }
  const token = bearer(req);
  if (!token) {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }
  adminInit();
  let uid: string;
  try {
    uid = (await getAuth().verifyIdToken(token)).uid;
  } catch {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }
  const r = await sendToUser(adminDb(), uid, msg);
  res.status(200).json(r);
}

/** ブラウザが購読に使う公開鍵（秘密ではない） */
export function runKey(_req: Req, res: Res): void {
  const key = env('VAPID_PUBLIC_KEY');
  res.setHeader('Cache-Control', 'no-store');
  if (!key) {
    res.status(503).json({ error: 'not configured' });
    return;
  }
  res.status(200).json({ key });
}
