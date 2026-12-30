import { runTest } from './_push';
import type { Req, Res } from './_push';

// 寝る前夜ほぐし の通知（テスト）
export default function handler(req: Req, res: Res): Promise<void> {
  return runTest(req, res, { title: '寝る前夜ほぐし', body: 'テスト通知です。この端末に通知が届いています。', tag: 'push-test' });
}
